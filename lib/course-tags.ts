// Course tags from 강의평 the owner copied and pasted, plus 동강 from the
// available section types. Shared by the browser and the server planner: no
// "use client", no network.
import { z } from "zod";
import { spring, springTerm } from "./spring-2027";
import type { Subject } from "./types";

export const homeworkLevels = ["많음", "보통", "없음"] as const;
export const teamLevels = ["많음", "보통", "없음"] as const;
export const gradingLevels = ["너그러움", "보통", "깐깐함", "F폭격기"] as const;
export const attendanceKinds = [
  "직접호출",
  "전자출결",
  "지정좌석",
  "혼용",
  "반영안함",
] as const;
export const examCounts = [
  "없음",
  "한 번",
  "두 번",
  "세 번",
  "네 번 이상",
] as const;

/** What one course's pasted reviews say. The pasted text itself is never kept. */
export const tagsSchema = z.object({
  code: z.string().regex(/^[A-Z]{2,5}\d{4}$/),
  name: z.string().max(120),
  honey: z.boolean(),
  great: z.boolean(),
  video: z.boolean().optional(),
  homework: z.enum(homeworkLevels).nullable(),
  team: z.enum(teamLevels).nullable(),
  grading: z.enum(gradingLevels).nullable(),
  attendance: z.enum(attendanceKinds).nullable(),
  exams: z.enum(examCounts).nullable(),
  rating: z.number().min(0).max(5).nullable(),
  reviews: z.number().int().min(0).max(10000),
  summary: z.string().max(300).optional(),
  source: z.enum(["rule", "ai"]),
  updated: z.string().max(40),
});
export type CourseTags = z.infer<typeof tagsSchema>;
export const tagStore = z
  .record(z.string().regex(/^[A-Z]{2,5}\d{4}$/), tagsSchema)
  .refine((r) => Object.keys(r).length <= 2000);

// ---------------------------------------------------------------- 동강 ----

/** 학부대학 강의유형 codes: A1 대면, B1 대면+동영상, C1 실시간, C2 동영상+실시간, C3 100% 동영상. */
export type SectionMode = "A1" | "B1" | "C1" | "C2" | "C3";
const table: Record<string, Record<string, SectionMode>> = {
  [springTerm]: Object.fromEntries(spring.filter(s => s.mode).map(s => [s.section, s.mode as SectionMode])),
};
export const modeLabel: Record<SectionMode, string> = {
  A1: "100% 대면",
  B1: "대면+동영상",
  C1: "100% 실시간 온라인",
  C2: "동영상+실시간",
  C3: "100% 동영상",
};
export function sectionMode(term: string, section: string) {
  return table[term]?.[section] as SectionMode | undefined;
}
export type VideoInfo = {
  /** Some section is all online (동영상 or 실시간). */
  full: boolean;
  /** Some section mixes 대면 with 동영상 content. */
  blended: boolean;
  /** The course appears in the 강의유형 tables at all. */
  known: boolean;
};
const videoCache = new Map<string, VideoInfo>();
export function videoInfo(code: string): VideoInfo {
  let hit = videoCache.get(code);
  if (hit) return hit;
  hit = { full: false, blended: false, known: false };
  for (const term of Object.values(table))
    for (const [section, mode] of Object.entries(term))
      if (section.startsWith(code + "-")) {
        hit.known = true;
        if (mode[0] === "C") hit.full = true;
        if (mode === "B1") hit.blended = true;
      }
  videoCache.set(code, hit);
  return hit;
}

// ------------------------------------------------------- 붙여넣기 분석 ----

const pick = <T extends string>(votes: Map<T, number>): T | null => {
  let best: T | null = null,
    n = 0;
  for (const [k, v] of votes) if (v > n) [best, n] = [k, v];
  return best;
};
const vote = <T extends string>(m: Map<T, number>, k: T | null) => {
  if (k) m.set(k, (m.get(k) ?? 0) + 1);
};

// Words Everytime uses for each category, mapped to our values.
const homeworkWord = (s: string) =>
  /많음|많다|많아/.test(s)
    ? "많음"
    : /보통/.test(s)
      ? "보통"
      : /없음|없다/.test(s)
        ? "없음"
        : null;
const gradingWord = (s: string) =>
  /F\s*폭격기/.test(s)
    ? "F폭격기"
    : /학점\s*느님|너그러/.test(s)
      ? "너그러움"
      : /매우\s*깐깐|깐깐/.test(s)
        ? "깐깐함"
        : /비율\s*채워|보통/.test(s)
          ? "보통"
          : null;
const attendanceWord = (s: string) =>
  /직접\s*호출|호명/.test(s)
    ? "직접호출"
    : /전자\s*출결/.test(s)
      ? "전자출결"
      : /지정\s*좌석/.test(s)
        ? "지정좌석"
        : /혼용/.test(s)
          ? "혼용"
          : /반영\s*안\s*함|미반영|안\s*함/.test(s)
            ? "반영안함"
            : null;
const examWord = (s: string) =>
  /네\s*번\s*이상|4\s*번\s*이상/.test(s)
    ? "네 번 이상"
    : /세\s*번|3\s*번/.test(s)
      ? "세 번"
      : /두\s*번|2\s*번/.test(s)
        ? "두 번"
        : /한\s*번|1\s*번/.test(s)
          ? "한 번"
          : /없음/.test(s)
            ? "없음"
            : null;
const labels: [
  RegExp,
  "homework" | "team" | "grading" | "attendance" | "exams",
][] = [
  [/^과제/, "homework"],
  [/^(조모임|팀플)/, "team"],
  [/^학점\s*(비율)?/, "grading"],
  [/^(출결|출석)/, "attendance"],
  [/^시험\s*(횟수)?/, "exams"],
];
const reader = {
  homework: homeworkWord,
  team: homeworkWord,
  grading: gradingWord,
  attendance: attendanceWord,
  exams: examWord,
};

const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
const honeyWords =
  /꿀강|꿀과목|꿀수업|개꿀|꿀이|널널|학점\s*(잘|후하|퍼)|에이쁠\s*많이|A\+?\s*많이|부담\s*없|편하게\s*들|날먹/g;
const hardWords = /빡세|빡셈|힘들|지옥|헬강|비추|노잼|폭격|학점\s*짜|후회/g;
const greatWords =
  /명강|강추|최고|추천|설명\s*(을\s*)?(정말\s*|진짜\s*)?잘|열정|배울\s*(점|게)|유익|재밌|재미있|인생\s*강의|친절/g;
const noAttendanceWords =
  /출(석|첵|결)\s*(을|은|는|도)?\s*(체크\s*)?(안|않|x|X|없|반영\s*(안|x|X))/g;
const videoWords =
  /동강|녹강|동영상\s*강의|사이버\s*강의|온라인\s*강의|녹화\s*강의/g;

/** Rules-only reading of pasted 강의평. Works offline and is the AI's fallback. */
export function readReviews(
  text: string,
  course: { code: string; name: string },
): CourseTags {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const votes = {
    homework: new Map(),
    team: new Map(),
    grading: new Map(),
    attendance: new Map(),
    exams: new Map(),
  } as Record<keyof typeof reader, Map<string, number>>;
  for (let i = 0; i < lines.length; i++) {
    for (const [re, key] of labels) {
      const m = lines[i].match(re);
      if (!m) continue;
      // "과제 많음" on one line, or the label alone with the value below it.
      const rest = lines[i].slice(m[0].length).replace(/^[\s:：|-]+/, "");
      const value =
        rest.length && rest.length <= 20
          ? reader[key](rest)
          : !rest.length && lines[i + 1] && lines[i + 1].length <= 12
            ? reader[key](lines[i + 1])
            : null;
      vote(votes[key], value);
      break;
    }
  }
  // Average rating: "평점 4.25", "4.25 / 5", or a lone number line.
  let rating: number | null = null;
  const stated =
    text.match(/평(균\s*)?점\s*[:：]?\s*([0-5](?:\.\d{1,2})?)/) ??
    text.match(/(?:^|\n)\s*([0-5]\.\d{1,2})\s*(?:\/\s*5(?:\.0)?)?\s*(?:\n|$)/);
  if (stated) rating = Number(stated[stated.length - 1]);
  const reviews = Math.max(count(text, /수강자/g), lines.length > 3 ? 1 : 0);
  const honeyN = count(text, honeyWords),
    hardN = count(text, hardWords),
    greatN = count(text, greatWords);
  const homework = pick(votes.homework) as CourseTags["homework"];
  const grading = pick(votes.grading) as CourseTags["grading"];
  let attendance = pick(votes.attendance) as CourseTags["attendance"];
  if (!attendance && count(text, noAttendanceWords) >= 1)
    attendance = "반영안함";
  const exams = pick(votes.exams) as CourseTags["exams"];
  const honey =
    grading === "너그러움" ||
    (honeyN >= 2 && honeyN > hardN) ||
    (grading !== "깐깐함" &&
      grading !== "F폭격기" &&
      homework === "없음" &&
      (exams === "없음" || exams === "한 번"));
  const great =
    (rating !== null && rating >= 4.3) ||
    (greatN >= 2 && greatN > hardN && (rating === null || rating >= 3.8));
  return {
    code: course.code,
    name: course.name,
    honey,
    great,
    video: count(text, videoWords) >= 1 || undefined,
    homework,
    team: pick(votes.team) as CourseTags["team"],
    grading,
    attendance,
    exams,
    rating,
    reviews,
    source: "rule",
    updated: new Date().toISOString(),
  };
}

/**
 * Courses the pasted text is most likely about, best first: an explicit
 * 학정번호 wins, then the longest course name found in the text. 전공 and
 * 교양 courses rank above other departments' courses on ties.
 */
export function guessCourse<T extends Subject>(
  text: string,
  subjects: T[],
): T[] {
  const flat = text.replace(/\s+/g, "");
  const codes = new Set(text.toUpperCase().match(/[A-Z]{2,5}\d{4}/g) ?? []);
  const head = text.split(/\r?\n/).slice(0, 8).join("").replace(/\s+/g, "");
  const scored: [number, T][] = [];
  const seen = new Set<string>();
  for (const s of subjects) {
    if (seen.has(s.code)) continue;
    const name = s.name.replace(/\s+/g, "");
    let score = 0;
    if (codes.has(s.code)) score = 1000;
    else if (name.length >= 2 && flat.includes(name))
      score = 100 + name.length * 4 + (head.includes(name) ? 50 : 0);
    if (!score) continue;
    seen.add(s.code);
    if (s.category.startsWith("전공")) score += 3;
    else if (s.category !== "미분류") score += 2;
    scored.push([score, s]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

// ------------------------------------------------------------- 표시 ----

export type Chip = { label: string; tone: "good" | "warn" | "info" };
/** Short chips for a course row, most useful first. */
export function chipsFor(
  tags: CourseTags | undefined,
  video: VideoInfo,
): Chip[] {
  const out: Chip[] = [];
  if (tags?.honey) out.push({ label: "꿀강", tone: "good" });
  if (tags?.great) out.push({ label: "명강", tone: "good" });
  if (video.full) out.push({ label: "동강", tone: "info" });
  else if (video.blended) out.push({ label: "일부 동강", tone: "info" });
  else if (tags?.video) out.push({ label: "동강(강의평)", tone: "info" });
  if (!tags) return out;
  if (tags.homework === "없음") out.push({ label: "과제 없음", tone: "good" });
  if (tags.homework === "많음") out.push({ label: "과제 많음", tone: "warn" });
  if (tags.team === "없음") out.push({ label: "팀플 없음", tone: "good" });
  if (tags.team === "많음") out.push({ label: "팀플 많음", tone: "warn" });
  if (tags.attendance === "반영안함")
    out.push({ label: "출석 체크 없음", tone: "good" });
  else if (tags.attendance)
    out.push({ label: "출석 " + tags.attendance, tone: "info" });
  if (tags.exams) out.push({ label: "시험 " + tags.exams, tone: "info" });
  if (tags.grading === "깐깐함" || tags.grading === "F폭격기")
    out.push({ label: "학점 " + tags.grading, tone: "warn" });
  return out;
}

// ------------------------------------------------------ AI 수강 설계 ----

export const tagPreferences = [
  "honey",
  "great",
  "light",
  "noAttendance",
  "video",
] as const;
export type TagPreference = (typeof tagPreferences)[number];
export const preferenceLabel: Record<TagPreference, string> = {
  honey: "꿀강",
  great: "명강",
  light: "과제·팀플 적은 수업",
  noAttendance: "출석 체크 없는 수업",
  video: "동강",
};

/**
 * Ranking bonus for AI 수강 설계 on the planner's score scale (a matching
 * interest is worth up to ~32). It only reorders courses that already fit
 * the requirements and the timetable.
 */
export function tagBonus(
  tags: CourseTags | undefined,
  video: VideoInfo,
  want: readonly TagPreference[] | undefined,
) {
  if (!want?.length) return 0;
  let bonus = 0;
  for (const w of want) {
    if (w === "video")
      bonus += video.full ? 24 : video.blended || tags?.video ? 10 : 0;
    if (!tags) continue;
    if (w === "honey" && tags.honey) bonus += 24;
    if (w === "great" && tags.great) bonus += 24;
    if (w === "light")
      bonus +=
        (tags.homework === "없음" ? 10 : tags.homework === "많음" ? -10 : 0) +
        (tags.team === "없음" ? 6 : tags.team === "많음" ? -8 : 0);
    if (w === "noAttendance")
      bonus +=
        tags.attendance === "반영안함"
          ? 14
          : tags.attendance === "직접호출" || tags.attendance === "지정좌석"
            ? -4
            : 0;
  }
  return bonus;
}

/** "꿀강·동강" style reason for a planner pick, or "" when nothing applies. */
export function tagReason(
  tags: CourseTags | undefined,
  video: VideoInfo,
  want: readonly TagPreference[] | undefined,
) {
  if (!want?.length) return "";
  const out: string[] = [];
  if (want.includes("honey") && tags?.honey) out.push("꿀강");
  if (want.includes("great") && tags?.great) out.push("명강");
  if (want.includes("video") && (video.full || video.blended || tags?.video))
    out.push(video.full ? "동강" : "일부 동강");
  if (want.includes("light") && tags?.homework === "없음")
    out.push("과제 없음");
  if (want.includes("noAttendance") && tags?.attendance === "반영안함")
    out.push("출석 체크 없음");
  return out.join("·");
}
