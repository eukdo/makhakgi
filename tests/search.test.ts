import { test, expect } from "vitest";
import { searchSubjects } from "@/lib/subject-search";
import { history, years, normalizeTitle } from "@/lib/history";
import { catalog, generalCatalog } from "@/lib/catalog";
import index from "@/lib/schools/yonsei/data/program-index.json";
test("manual search covers the full bulletin archive irrespective of the active curriculum", () => {
  const hits = searchSubjects("", 2026, generalCatalog);
  const all = new Set(hits.map((x) => x.c.code).filter(Boolean));
  const expected = new Set([
    ...years.flatMap((y) => Object.keys(history[y].records)),
    ...Object.keys(index[2026].extra),
    ...catalog.map((c) => c.code),
  ]);
  expect(all.size).toBe(expected.size);
  expect([...expected].filter((c) => !all.has(c))).toEqual([]);
  expect(hits.filter((h) => h.c.code).length).toBe(all.size);
  const names = new Set(
    hits.filter((h) => !h.c.code).map((h) => normalizeTitle(h.c.name)),
  );
  for (const year of years)
    for (const [, name] of history[year].liberal) {
      if (!names.has(normalizeTitle(name)))
        expect(
          searchSubjects(name, year, generalCatalog).some(
            (h) => normalizeTitle(h.c.name) === normalizeTitle(name),
          ),
        ).toBe(true);
    }
}, 15000);
test("catalog search keeps most relevant editions, old titles, code-less liberal courses and unverified credits", () => {
  expect(searchSubjects("kor-1001", 2023, catalog)[0]).toMatchObject({
    year: 2023,
    c: { code: "KOR1001", category: "미분류" },
  });
  expect(
    searchSubjects("역사란 무", 2026, []).find((h) => h.c.code === "YCE1101")?.c
      .credits,
  ).toBe(-1);
  expect(
    searchSubjects("기초인공지능", 2026, catalog).some(
      (h) => h.c.code === "EEE3314",
    ),
  ).toBe(true);
  const hits = searchSubjects("배드민턴", 2026, catalog);
  expect(hits.some((h) => h.group === "체육과건강" && !h.c.code)).toBe(true);
  expect(hits.some((h) => h.c.code === "SLS1115")).toBe(true);
});

test("계획용 검색은 개설 예정 자료의 과목명과 학점만 사용한다", () => {
  const hits = searchSubjects("", 2027, catalog);
  expect(hits).toHaveLength(1458);
  expect(hits.every(h => !h.year && !h.url)).toBe(true);
  expect(searchSubjects("MAT2017", 2027, catalog)[0].c.credits).toBe(3);
  expect(searchSubjects("ATM4114", 2027, catalog)[0].c.credits).toBe(-1);
  expect(searchSubjects("인공지능프로그래밍", 2027, catalog)[0].c.code).toBe("AIC2100");
  // Renamed courses are still found by their old name, after exact matches.
  const old = searchSubjects("기초인공지능", 2027, catalog).find(h => h.c.code === "EEE3314");
  expect(old).toMatchObject({ c: { name: "머신러닝" }, alias: "기초인공지능" });
});
