import data from "./schools/yonsei/data/spring-2027.json";

export const springTerm = "2027-1학기";
export const springSource = "개설 예정";
export const spring = data.map((row) => {
  const [section, title, credits, campus, time, mode, usable, conflict] =
    row as [string, string, number | null, string, string, string, boolean, boolean];
  return { code: section.split("-")[0], section, title, credits, campus, time, mode, usable, conflict };
});

export const springSubjects = new Map<string, (typeof spring)[number]>();
for (const row of spring) {
  const current = springSubjects.get(row.code);
  if (!current || (current.credits === null && row.credits !== null)) {
    springSubjects.set(row.code, row);
  }
}
