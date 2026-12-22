import { catalog as legacy, courseNames } from "./catalog";
import {
  areaFor,
  bulletinCredits,
  history,
  years,
  liberalMatches,
  normalizeTitle,
  source,
  suggestedCategory,
} from "./history";
import type { Subject } from "./types";
import { springSubjects } from "./spring-2027";
import index from "./schools/yonsei/data/program-index.json";

type Edition = {
  year: number;
  name: string;
  credits: number | null;
  url: string;
  group?: string;
};
type Item = {
  key: string;
  code: string;
  editions: Map<number, Edition>;
  names: Map<string, string>;
  fallback?: Subject;
};
export type Hit = {
  key: string;
  c: Subject;
  year?: number;
  url?: string;
  group?: string;
  alias?: string;
  score: number;
};
let cache: Item[] | undefined;
function directory() {
  if (cache) return cache;
  const items = new Map<string, Item>();
  function insert(code: string, row: Edition) {
    const key = code || row.group + "/" + normalizeTitle(row.name);
    const item: Item = items.get(key) ?? {
      key,
      code,
      editions: new Map(),
      names: new Map(),
    };
    if (!item.editions.has(row.year)) item.editions.set(row.year, row);
    item.names.set(normalizeTitle(row.name), row.name);
    items.set(key, item);
  }
  for (const y of years) {
    const ed = history[y];
    if (y === 2026)
      for (const [code, [name, credits, , , page]] of Object.entries(
        index[2026].extra,
      ) as [string, [string, number, number, number, number]][])
        insert(code, { year: y, name, credits, url: source(y, page) });
    for (const [code, [name, credits, page, volume]] of Object.entries(
      ed.records,
    ))
      insert(code, {
        year: y,
        name,
        credits: bulletinCredits(code, y, credits),
        url: source(y, page, volume),
      });
    for (const [group, name, page] of ed.liberal)
      if (!liberalMatches(name, y).length)
        insert("", {
          year: y,
          group,
          name,
          credits: null,
          url: source(y, page),
        });
  }
  for (const c of legacy) {
    const item: Item = items.get(c.code) ?? {
      key: c.code,
      code: c.code,
      editions: new Map(),
      names: new Map(),
    };
    item.fallback = {
      ...c,
      category: c.category === "채플" ? "채플" : "미분류",
      area: undefined,
    };
    for (const name of courseNames(c))
      item.names.set(normalizeTitle(name), name);
    items.set(c.code, item);
  }
  cache = [...items.values()];
  return cache;
}
export function searchSubjects(
  query: string,
  year: number,
  catalog: Subject[],
) {
  const q = normalizeTitle(query);
  if (year >= 2027) {
    const known = new Map(catalog.map(c => [c.code, c]));
    const results = new Map<string, Hit>();
    const former = new Map(directory().map((i) => [i.code, i.names]));
    for (const { code, title, credits } of springSubjects.values()) {
      const name = normalizeTitle(title);
      let score = !q ? 1 : code === q ? 8 : name === q ? 7 : code.startsWith(q) ? 6 :
        name.startsWith(q) ? 5 : code.includes(q) ? 3 : name.includes(q) ? 2 : 0;
      // Names from earlier bulletins ("기초인공지능" → 머신러닝) rank last.
      let alias: string | undefined;
      if (!score)
        for (const [n, old] of former.get(code) ?? [])
          if (n.includes(q)) {
            score = n === q ? 1.5 : 1;
            alias = old;
            if (n === q) break;
          }
      if (!score || (results.get(code)?.score ?? 0) >= score) continue;
      const base = known.get(code);
      const c: Subject = {
        ...base, code, name: title, credits: credits ?? -1,
        level: base?.level ?? Number(code.match(/\d/)?.[0] ?? 0) * 1000,
        category: base?.category ?? suggestedCategory(title, year, code),
        area: base?.area ?? areaFor(title, year, code),
      };
      results.set(code, { c, score, key: code, alias });
    }
    return [...results.values()].sort((a,b) => b.score-a.score || a.key.localeCompare(b.key));
  }
  const known = new Map(catalog.map((c) => [c.code, c]));
  const hits: Hit[] = [];
  for (const item of directory()) {
    const { code, editions, key, names } = item;

    let score = !q
      ? 1
      : code === q
        ? 8
        : code.startsWith(q)
          ? 6
          : code.includes(q)
            ? 3
            : 0;
    let match: string | undefined;
    if (q)
      for (const [n, title] of names) {
        const rank = n === q ? 7 : n.startsWith(q) ? 5 : n.includes(q) ? 2 : 0;
        if (rank > score) {
          score = rank;
          match = title;
        }
      }
    if (!score) continue;
    const row =
      editions.get(year) ??
      (match
        ? [...editions.values()].find((e) => e.name === match)
        : undefined) ??
      editions.values().next().value;
    const local = known.get(code);
    const base = local ?? item.fallback;
    let c: Subject;
    if (row) {
      const same =
        base && normalizeTitle(base.name) === normalizeTitle(row.name);
      // Some tables place empty parentheses after the label. Use an intact spelling only
      // when it matches this edition after normalization.
      const name = /\(\s*\)/.test(row.name)
        ? ([...editions.values()].find(
            (e) =>
              normalizeTitle(e.name) === normalizeTitle(row.name) &&
              !/\(\s*\)/.test(e.name),
          )?.name ?? row.name)
        : row.name;
      c = {
        ...(same ? base : {}),
        name,
        code,
        level: Number(code[3] || 0) * 1000,
        credits: row.credits ?? (same ? base.credits : -1),
        category:
          local && local.category !== "미분류"
            ? local.category
            : suggestedCategory(row.name, row.year, code),
        area:
          (same ? base.area : undefined) ?? areaFor(row.name, row.year, code),
      };
    } else if (base) c = base;
    else continue;
    hits.push({
      key,
      c,
      year: row?.year,
      url: row?.url,
      group: row?.group,
      score: score * 10 + Number(row?.year === year) * 2 + Number(!!code),
      alias:
        match && normalizeTitle(match) !== normalizeTitle(c.name)
          ? match
          : undefined,
    });
  }
  return hits.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}
