import { spring, springSections, springSubjects, springSource, springTerm } from "./spring-2027";
import { periods, sectionRow } from "./section-rows.mjs";
import type { Course, Subject } from "./types";
import { historicSubject } from "./history";

export const handbook =
  "https://underwood1.yonsei.ac.kr/com/lgin/SsoCtr/initExtPageWork.do?link=handbList&locale=ko";
export type SectionRow = [string, string, number, string, string];
export type Meeting = {
  section: string;
  time: string;
  campus: string;
  sourceTerm: string;
  source: "편람" | "교양 공지" | "가져온 자료" | typeof springSource;
};
export type TimetableOptions = {
  mode: "auto" | "only" | "practice";
  /** "신촌", "국제", "" for both, or "auto" to favour `home` softly. */
  campus?: string;
  /** With campus "auto", the campus this semester is lived on (1학년: 국제). */
  home?: string;
  unavailable?: string;
  imported?: SectionRow[];
  notices?: SectionRow[];
  /** Weekdays to keep free, such as ["금"]. */
  freeDays?: string[];
  /** Earliest period a class may start. 2 skips 9시 1교시 and earlier. */
  startAfter?: number;
  /** Last period a class may use. 9 ends by 18시. */
  endBefore?: number;
  /** Saturday and Sunday sections are skipped unless this is true. */
  weekend?: boolean;
  /** compact: fewer days and gaps. balanced: lighter days with a lunch break. */
  style?: "compact" | "balanced";
};
export const weekdays = "월화수목금토일";
// Yonsei periods are one hour each, 1교시 starting at 9시.
export const clock = (n: number) => String(n + 8).padStart(2, "0") + ":00";
const dayOf = (slot: number) => Math.floor(slot / 32);
const hourOf = (slot: number) => (slot % 32) - 1;
export function asSections(rows: unknown): SectionRow[] {
  if (!Array.isArray(rows) || rows.length > 20000) return [];
  return rows.filter(
    (r): r is SectionRow =>
      Array.isArray(r) &&
      r.length === 5 &&
      typeof r[2] === "number" &&
      r.every((x, i) => i === 2 || typeof x === "string") &&
      !!sectionRow(r[0], r[1], r[2], r[3], r[4]),
  );
}
type Slot = Meeting & {
  mask: bigint;
  credits: number;
  days: number;
  hours: number;
  cost: number;
};
const maskOf = (slots: number[]) =>
  slots.reduce((a, n) => a | (BigInt(1) << BigInt(n)), BigInt(0));
const daysOf = (slots: number[]) =>
  slots.reduce((a, n) => a | (1 << dayOf(n)), 0);
// Periods a preference rules out, as one mask over the whole week.
function preferenceMask(config: TimetableOptions) {
  const slots: number[] = [];
  const free = new Set(config.freeDays ?? []);
  for (let day = 0; day < 7; day++)
    for (let n = -1; n <= 23; n++)
      if (
        free.has(weekdays[day]) ||
        (day >= 5 && !config.weekend) ||
        (config.startAfter !== undefined && n < config.startAfter) ||
        (config.endBefore !== undefined && n > config.endBefore)
      )
        slots.push(day * 32 + n + 1);
  return maskOf(slots);
}
// Cost of one section on its own, so the search tries pleasant times first.
function slotCost(slots: number[]) {
  let cost = 0;
  for (const n of slots) {
    const h = hourOf(n);
    if (h <= 0) cost += 6;
    else if (h === 1) cost += 1;
    if (h >= 10) cost += 5;
  }
  return cost;
}
const plannedRows: SectionRow[] = spring.flatMap((s) =>
  s.usable || s.manual ? [[springTerm, s.section, s.credits ?? -1, s.campus, s.time]] : [],
);

export function plannedSection(m: Meeting) {
  if (m.source === springSource && m.sourceTerm === springTerm)
    return springSections.get(m.section);
}

// A manually confirmed section may be kept when filling an existing plan.
export function matchesCredits(slot: Slot, credits: number, fixed?: string) {
  if (fixed && fixed !== slot.section) return false;
  if (!fixed && plannedSection(slot)?.manual) return false;
  return slot.credits === credits || (slot.credits < 0 && credits > 0);
}

export function scheduleFor(
  year: number,
  term: string,
  config: TimetableOptions,
) {
  const key = year + "-" + term;
  if (key < springTerm) return;
  const own = config.imported?.filter((r) => r[0] === key) ?? [];
  const usePlanned = config.mode !== "only";
  const exact =
    (usePlanned && key === springTerm) ||
    config.notices?.some((r) => r[0] === key) ||
    own.length;
  const sourceTerm =
    !exact && config.mode === "practice" && year > 2027 && term === "1학기"
      ? springTerm
      : key;
  const rows = new Map<
    string,
    { row: SectionRow; source: Meeting["source"] }
  >();
  const add = (list: SectionRow[], source: Meeting["source"]) => {
    for (const row of list)
      if (row[0] === sourceTerm) rows.set(row[1], { row, source });
  };
  if (usePlanned && sourceTerm === springTerm) add(plannedRows, springSource);
  const notices = config.notices?.filter(r => r[0] === sourceTerm) ?? [];
  const published = new Set(notices.map(r => r[1].split("-")[0]));
  for (const id of rows.keys())
    if (published.has(id.split("-")[0])) rows.delete(id);
  add(notices, "교양 공지");
  // An imported list supersedes all older sections of the same subject.
  const updates = new Set(own.map((r) => r[1].split("-")[0]));
  for (const id of rows.keys())
    if (updates.has(id.split("-")[0])) rows.delete(id);
  add(own, "가져온 자료");
  if (!rows.size) return;
  const busy = config.unavailable?.trim() ?? "";
  const typed = maskOf(periods(busy));
  if (busy && !typed)
    throw new Error("피할 시간은 월1,2/금5처럼 입력하세요.");
  const blocked = typed | preferenceMask(config);
  const index = new Map<string, Slot[]>();
  // Subjects whose every section was dropped by a time preference, not by campus.
  const excluded = new Set<string>();
  for (const {
    row: [, section, credits, campus, time],
    source,
  } of rows.values()) {
    if (config.campus && config.campus !== "auto" && campus !== "온라인" && campus !== config.campus)
      continue;
    const slots = periods(time);
    if (!slots.length) continue;
    const mask = maskOf(slots);
    const code = section.split("-")[0];
    if (mask & blocked) {
      excluded.add(code);
      continue;
    }
    const choices = index.get(code) ?? [];
    choices.push({
      section,
      credits,
      campus,
      time,
      mask,
      sourceTerm,
      source,
      days: daysOf(slots),
      hours: slots.length,
      cost:
        slotCost(slots) +
        (config.campus === "auto" && config.home && campus !== "온라인" && campus !== config.home
          ? 50
          : 0),
    });
    index.set(code, choices);
  }
  for (const code of index.keys()) excluded.delete(code);
  for (const choices of index.values()) choices.sort((a, b) => a.cost - b.cost);
  return {
    index,
    excluded,
    style: config.style ?? "balanced",
    sourceTerm,
    simulation: key !== sourceTerm,
    provisional: [...rows.values()].some(r => r.source === springSource),
    count: [...rows.values()].filter(({row, source}) => source !== springSource || !springSections.get(row[1])?.manual).length,
  };
}
type Schedule = NonNullable<ReturnType<typeof scheduleFor>>;
export function sectionChoices(schedule: Schedule | undefined, code: string, others: Course[]) {
  const busy = others.flatMap(c => c.meeting ? [{name:c.name, mask:maskOf(periods(c.meeting.time))}] : []);
  return (schedule?.index.get(code) ?? []).map(({mask,credits,days:_d,hours:_h,cost:_c,...meeting})=>({
    meeting,credits,
    conflict: busy.find(x=>Boolean(x.mask & mask))?.name,
  })).sort((a,b)=>a.meeting.section.localeCompare(b.meeting.section));
}
export type WeekStats = {
  days: string[];
  freeDays: string[];
  hours: number;
  gaps: number;
  first?: number;
  last?: number;
  longest: number;
  campuses: string[];
  moves: number;
};
// Shape of a week: which days have class, idle hours between classes, the
// longest run without a break, and days that need both campuses.
export function weekStats(meetings: Pick<Meeting, "time" | "campus">[]): WeekStats {
  const byDay = Array.from({ length: 7 }, () => new Set<number>());
  const campusByDay = Array.from({ length: 7 }, () => new Set<string>());
  for (const m of meetings)
    for (const n of periods(m.time)) {
      byDay[dayOf(n)].add(hourOf(n));
      if (m.campus !== "온라인") campusByDay[dayOf(n)].add(m.campus);
    }
  let hours = 0,
    gaps = 0,
    longest = 0,
    first: number | undefined,
    last: number | undefined;
  const days: string[] = [];
  byDay.forEach((set, day) => {
    if (!set.size) return;
    days.push(weekdays[day]);
    const list = [...set].sort((a, b) => a - b);
    hours += list.length;
    gaps += list.at(-1)! - list[0] + 1 - list.length;
    first = first === undefined ? list[0] : Math.min(first, list[0]);
    last = last === undefined ? list.at(-1)! : Math.max(last, list.at(-1)!);
    let run = 0;
    for (let h = list[0]; h <= list.at(-1)!; h++) {
      run = set.has(h) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
  });
  return {
    days,
    freeDays: Array.from(weekdays.slice(0, 5)).filter((d) => !days.includes(d)),
    hours,
    gaps,
    first,
    last,
    longest,
    campuses: [...new Set(meetings.map((m) => m.campus).filter(c => c !== "온라인"))],
    moves: campusByDay.filter((s) => s.size > 1).length,
  };
}
// Soft cost of a whole week. Hard rules (overlap, campus travel, blocked
// periods) are enforced by the search, so this only ranks valid weeks.
function weekCost(occupied: bigint, style: Schedule["style"]) {
  let cost = 0;
  for (let day = 0; day < 7; day++) {
    const bits = Number((occupied >> BigInt(day * 32)) & BigInt(0xffffffff));
    if (!bits) continue;
    const hours: number[] = [];
    for (let b = 0; b < 32; b++) if (bits & (1 << b)) hours.push(b - 1);
    const span = hours.at(-1)! - hours[0] + 1;
    const gaps = span - hours.length;
    let run = 0,
      longest = 0;
    for (let h = hours[0]; h <= hours.at(-1)!; h++) {
      run = hours.includes(h) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    const lunch = hours.includes(3) && hours.includes(4) && hours.includes(5);
    if (style === "compact") {
      cost += 14 + gaps * 3 + Math.max(0, longest - 5) * 3 + (lunch ? 2 : 0);
    } else {
      cost +=
        6 +
        Math.max(0, gaps - 1) * 3 +
        Math.max(0, hours.length - 6) * 4 +
        Math.max(0, longest - 4) * 3 +
        (lunch ? 5 : 0);
    }
  }
  return cost;
}
export type Arrangement = { meetings: Meeting[]; cost: number };
// Search section combinations, most constrained course first. Overlapping
// periods, both campuses on one day and preference-blocked periods are never
// allowed. With `best` the search keeps going inside its budget and returns
// the cheapest distinct weeks; otherwise it returns the first valid week.
export function arrangements(
  rows: Subject[],
  schedule: Schedule,
  locked = new Map<string, string>(),
  { best = 1, budget = 6000, exhaustive = false } = {},
): Arrangement[] {
  const order = rows
    .map((c, i) => {
      const fixed = locked.get(c.code);
      const seen = new Set<string>();
      const choices =
        schedule.index.get(c.code)?.filter((x) => {
          const id = x.mask + x.campus;
          if (
            !matchesCredits(x, c.credits, fixed) ||
            seen.has(id)
          )
            return false;
          seen.add(id);
          return true;
        }) ?? [];
      return { i, choices };
    })
    .sort((a, b) => a.choices.length - b.choices.length);
  const found: Arrangement[] = [];
  const keys = new Set<string>();
  const selected: Slot[] = [];
  let stop = false;
  function visit(n: number, occupied: bigint, sinchon: number, intl: number) {
    if (stop) return;
    if (n === order.length) {
      const cost =
        weekCost(occupied, schedule.style) +
        selected.reduce((a, s) => a + s.cost, 0);
      const key = occupied.toString() + "/" + sinchon + "/" + intl;
      if (keys.has(key)) return;
      keys.add(key);
      found.push({
        cost,
        meetings: selected.map(
          ({ mask: _m, credits: _c, days: _d, hours: _h, cost: _s, ...m }) => m,
        ),
      });
      found.sort((a, b) => a.cost - b.cost);
      if (found.length > best) found.pop();
      if (!exhaustive) stop = true;
      return;
    }
    const { i, choices } = order[n];
    for (const slot of choices) {
      if (--budget < 0) {
        stop = true;
        return;
      }
      if (occupied & slot.mask) continue;
      if (slot.campus === "국제" ? sinchon & slot.days : slot.campus === "신촌" && (intl & slot.days))
        continue;
      selected[i] = slot;
      visit(
        n + 1,
        occupied | slot.mask,
        slot.campus === "신촌" ? sinchon | slot.days : sinchon,
        slot.campus === "국제" ? intl | slot.days : intl,
      );
      if (stop) return;
    }
  }
  visit(0, BigInt(0), 0, 0);
  return found;
}
export function arrange(
  rows: Subject[],
  schedule: Schedule,
  locked = new Map<string, string>(),
): Meeting[] | undefined {
  return arrangements(rows, schedule, locked)[0]?.meetings;
}
// The cheapest valid weeks for a fixed set of courses, for picking among.
export function bestArrangements(
  rows: Subject[],
  schedule: Schedule,
  locked = new Map<string, string>(),
  count = 3,
) {
  return arrangements(rows, schedule, locked, {
    best: count,
    budget: 60000,
    exhaustive: true,
  });
}
// Extra cost a course adds to a semester's week, from a quick search.
export function addedCost(
  rows: Subject[],
  schedule: Schedule,
  locked = new Map<string, string>(),
) {
  const found = arrangements(rows, schedule, locked, {
    best: 1,
    budget: 400,
    exhaustive: true,
  });
  return found[0];
}
// A section is lab-heavy when it meets well beyond its credit hours.
export function heavy(m: Pick<Meeting, "time">, credits: number) {
  return periods(m.time).length >= credits + 2;
}
export function timetablePool(
  pool: Subject[],
  schedule: Schedule,
  includeGeneral: boolean,
) {
  const byCode = new Map(pool.map((c) => [c.code, c]));
  if (includeGeneral)
    for (const [code, all] of schedule.index) {
      const choices = all.filter(s => !plannedSection(s)?.manual);
      if (!choices.length) continue;
      if (byCode.has(code) || !/^(YC|UC)/.test(code)) continue;
      const known = historicSubject(code, 2026);
      if (
        !known?.area ||
        known.category !== "필수교양" ||
        known.area === "체육과 건강"
      )
        continue;
      if (!choices.every((x) => x.credits === choices[0].credits)) continue;
      byCode.set(code, { ...known, credits: choices[0].credits, yearLevel: 1 });
    }
  return [...byCode.values()].flatMap(c => {
    const sections = schedule.index.get(c.code)?.filter(s => !plannedSection(s)?.manual);
    if (!sections?.length) return [];
    const current = springSubjects.get(c.code);
    if (current && sections.every(s => s.source === springSource)) {
      return [{ ...c, name: current.title, credits: sections[0].credits }];
    }
    return sections.some(s => s.credits === c.credits) ? [c] : [];
  });
}
export function collisionWarnings(courses: Course[]) {
  const seen = new Map<number, string>();
  const list: string[] = [];
  for (const c of courses) {
    if (!c.meeting) continue;
    const slots = periods(c.meeting.time);
    const other = slots.map((s) => seen.get(s)).find(Boolean);
    if (other) list.push(other + " · " + c.name + " 강의시간이 겹칩니다.");
    for (const s of slots) seen.set(s, c.name);
  }
  return list;
}
export function meetingText(c: Course) {
  const m = c.meeting;
  if (!m) return "";
  return [
    m.section,
    m.time,
    m.campus,
    m.sourceTerm === c.year + "-" + c.term ? m.source : m.sourceTerm + " 모의",
  ].join(" · ");
}
export type Offering = {
  term: string;
  source: Meeting["source"];
  sections: { section: string; credits: number | null; creditYear?: number; conflict?: boolean; campus: string; time: string }[];
};
// Live notices replace scheduled offerings for the same subject and term.
export function offerings(code: string, notices: SectionRow[] = []) {
  const prefix = code.trim().toUpperCase() + "-";
  const terms = new Map<string, Offering>();
  const add = (rows: SectionRow[], source: Meeting["source"]) => {
    const fresh = new Set<string>();
    for (const [term, section, credits, campus, time] of rows) {
      if (!section.startsWith(prefix)) continue;
      if (!fresh.has(term)) {
        fresh.add(term);
        terms.set(term, { term, source, sections: [] });
      }
      terms.get(term)!.sections.push({ section, credits, campus, time });
    }
  };
  const preview = spring.filter(s => s.section.startsWith(prefix));
  if (preview.length) terms.set(springTerm, { term: springTerm, source: springSource, sections: preview });
  add(notices.filter(r => r[0] >= springTerm), "교양 공지");
  for (const o of terms.values())
    o.sections.sort((a, b) => a.section.localeCompare(b.section));
  return [...terms.values()].sort((a, b) => b.term.localeCompare(a.term));
}

const termIndex = new Map<string, Map<string, number>>();
for (const { code } of spring) {
  const terms = termIndex.get(code) ?? new Map<string, number>();
  terms.set(springTerm, (terms.get(springTerm) ?? 0) + 1);
  termIndex.set(code, terms);
}
export function offeredTerms(code: string) {
  return termIndex.get(code.trim().toUpperCase()) ?? new Map<string, number>();
}
