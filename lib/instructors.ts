import { z } from "zod";
import teachers from "./schools/yonsei/data/spring-instructors.json";
import { readReviews, tagsSchema, type CourseTags } from "./course-tags";
import type { Data } from "./types";
import type { Meeting } from "./timetable";
import { springTerm } from "./spring-2027";

const scope = /^(?:EEE|YC[A-Z]|UC[A-Z])\d{4}$/;
export const supportsTeachers = (code: string) => scope.test(code);
export const teacherName = z.string().trim().min(2).max(50)
  .regex(/^[\p{L}][\p{L} .·'-]*$/u)
  .refine(name => !Object.hasOwn(Object.prototype, name));
export const instructorStore = z.record(z.string().regex(scope), z.record(teacherName, tagsSchema))
  .refine(store => Object.entries(store).every(([code, rows]) =>
    Object.values(rows).every(t => t.code === code)));

const roster = new Map<string, Map<string, string[]>>();
for (const [section, name] of Object.entries(teachers)) {
  const [code, number] = section.split("-");
  const group = roster.get(code) ?? new Map<string, string[]>();
  group.set(name, [...new Set([...(group.get(name) ?? []), number])]);
  roster.set(code, group);
}

export function instructors(code: string, saved?: Record<string, CourseTags>) {
  const group = roster.get(code);
  return [...new Set([...(group?.keys() ?? []), ...Object.keys(saved ?? {})])]
    .map(name => ({ name, sections: group?.get(name) ?? [], tags: saved?.[name] }));
}

export function instructorOf(m?: Meeting) {
  if (!m || m.sourceTerm !== springTerm || m.source !== "개설 예정") return;
  return (teachers as Record<string,string>)[m.section];
}

export function tagsFor(d: Data, code: string, meeting?: Meeting) {
  const name = instructorOf(meeting);
  return (name ? d.instructorTags?.[code]?.[name] : undefined) ?? d.reviewTags?.[code];
}

export function withInstructor(d: Data, code: string, name: string, tags?: CourseTags): Data {
  const store = { ...d.instructorTags };
  const rows = { ...store[code] };
  const key = teacherName.parse(name);
  if (!supportsTeachers(code) || (tags && tags.code !== code)) throw Error("과목 확인 필요");
  if (tags) rows[key] = tagsSchema.parse(tags);
  else delete rows[key];
  if (Object.keys(rows).length) store[code] = rows;
  else delete store[code];
  return { ...d, instructorTags: store };
}

// Only parse numeric summaries and category labels. Never keep pasted sentences.
export function parseSummary(text: string, course: {code: string; name: string}) {
  const tokens = text.replace(/\r/g, "").replace(/[ \t]*%/g, "%")
    .replace(/학점\s*비율/g, "성적").replace(/시험\s*횟수/g, "시험")
    .replace(/(한|두|세|네)\s+번/g, "$1번")
    .split(/[\s:：|]+/).filter(Boolean);
  const names = ["과제", "조모임", "팀플", "성적", "출결", "시험"];
  const selected: string[] = [];
  for (const label of names) {
    const i = tokens.indexOf(label);
    if (i < 0) continue;
    const votes: [string, number][] = [];
    for (let j = i+1; j < tokens.length && j <= i+9; j++) {
      const word = tokens[j];
      if (!/^(없음|보통|많음|너그러움|학점느님|깐깐함|F폭격기|전자출결|직접호명|직접호출|지정좌석|반영안함|복합적|혼용|[한두세네]번(이상)?)$/.test(word)) break;
      const percent = tokens[j+1];
      const weight = /^\d{1,3}(?:\.\d+)?%$/.test(percent) ? parseFloat(percent) : 0;
      if (weight <= 100) votes.push([word, weight]);
      if (percent?.endsWith("%")) j++;
    }
    votes.sort((a,b) => b[1]-a[1]);
    if (votes.length && votes[0][1] !== votes[1]?.[1]) {
      const word = votes[0][0].replace("복합적","혼용");
      selected.push((label === "성적" ? "학점 비율" : label) + " " + word);
    }
  }
  const rating = text.match(/(?:평점\s*[:：]?\s*|(?:^|\n)\s*)([0-5](?:\.\d{1,2})?)\s*(?:\/\s*5|\(\s*[\d,]+개\)|$)/m);
  const count = text.match(/\(([\d,]+)개\)/);
  const reviews = Number(count?.[1].replaceAll(",", "") ?? 0);
  const tags = readReviews(selected.join("\n"), course);
  tags.rating = rating && Number(rating[1]) <= 5 && (!count || reviews) ? Number(rating[1]) : null;
  tags.reviews = reviews <= 10000 ? reviews : 0;
  tags.great = tags.rating !== null && tags.rating >= 4.3;
  return tags;
}
