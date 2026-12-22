import data from "./schools/yonsei/data/spring-2027.json";

import { history, years, normalizeTitle, bulletinCredits } from "./history";
import programs from "./schools/yonsei/data/program-index.json";
import { periods, sectionRow } from "./section-rows.mjs";

const extra = programs as unknown as Record<number, { extra: Record<string, [string, number]> }>;
const titleKey = (title: string) => normalizeTitle(title.replaceAll("ㆍ", "·"));

function lookupCredits(code: string, title: string) {
  for (const year of years) {
    const record = history[year].records[code];
    const supplement = extra[year]?.extra[code];
    for (const row of [record, supplement]) {
      if (!row || titleKey(row[0]) !== titleKey(title)) continue;
      const value = bulletinCredits(code, year, row[1]);
      if (value !== null && value > 0 && value <= 24) return { value, year };
    }
  }
}

export const springTerm = "2027-1학기";
export const springSource = "개설 예정";
export const spring = data.map((row) => {
  const [section, title, original, campus, time, mode, originalUsable, conflict] =
    row as [string, string, number | null, string, string, string, boolean, boolean];
  const code = section.split("-")[0];
  const match = original === null ? lookupCredits(code, title) : undefined;
  const credits = original ?? match?.value ?? null;
  const usable = originalUsable || (!!match && !conflict && !time.includes(":") &&
    !!sectionRow(springTerm, section, credits, campus, time));
  const manual = original === null && !usable && periods(time).length > 0;
  return { code, section, title, credits, campus, time, mode, usable, conflict,
    manual, creditYear: match?.year, missingInSource: original === null };
});

export const springSections = new Map(spring.map(row => [row.section, row]));
export const springSubjects = new Map<string, (typeof spring)[number]>();
for (const row of spring) {
  const current = springSubjects.get(row.code);
  if (!current || (current.credits === null && row.credits !== null)) {
    springSubjects.set(row.code, row);
  }
}
