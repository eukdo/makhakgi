import { periods, clockRanges } from "./section-rows.mjs";
import { activePlan, upcoming } from "./academic";
import type { Course, Data } from "./types";

export type ClassBlock = {
  name: string;
  code: string;
  campus: string;
  day: number; // 0 = 월
  start: number; // hour, 24h
  end: number; // hour the last period ends
};

/** Korea-time calendar parts for `now`. */
export function seoulNow(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600000);
  return {
    year: k.getUTCFullYear(),
    month: k.getUTCMonth() + 1,
    date: k.getUTCDate(),
    // 0 = 월 … 6 = 일
    weekday: (k.getUTCDay() + 6) % 7,
    hour: k.getUTCHours() + k.getUTCMinutes() / 60,
  };
}

/** A short greeting that fits the time of day in Seoul. */
export function greeting(hour: number) {
  if (hour < 5) return "늦은 밤이에요, 너무 무리하지 마세요";
  if (hour < 11) return "좋은 아침이에요, 오늘 일정부터 볼까요?";
  if (hour < 14) return "점심은 챙겨 드셨나요?";
  if (hour < 18) return "오후도 힘내요, 하나씩 끝내 봐요";
  if (hour < 22) return "오늘 하루도 수고 많았어요";
  return "하루 마무리, 내일 일정만 확인해요";
}

/**
 * Approximate class weeks per semester (Yonsei 개강 3월 초 / 9월 1일,
 * 종강 6월·12월 셋째 주), through the last day of finals.
 */
export function termRange(year: number, term: string) {
  return term === "1학기"
    ? { start: `${year}-03-02`, end: `${year}-06-21` }
    : { start: `${year}-09-01`, end: `${year}-12-21` };
}

/** The semester running now, or null during a break. */
export function currentTerm(now = new Date()) {
  const { year, month, date } = seoulNow(now);
  const today = [year, month, date].map((n) => String(n).padStart(2, "0")).join("-");
  for (const term of ["1학기", "2학기"]) {
    const { start, end } = termRange(year, term);
    if (start <= today && today <= end) return { year, term };
  }
  return null;
}

/** One block per meeting day of a course: consecutive periods merge. */
export function blocks(
  c: Pick<Course, "name" | "code" | "meeting">,
): ClassBlock[] {
  if (!c.meeting) return [];
  const ranges = clockRanges(c.meeting.time);
  if (ranges.length) return ranges.map(({day,start,end}) => ({
    day, name: c.name, code: c.code, campus: c.meeting!.campus,
    start: start / 60, end: end / 60,
  }));
  const byDay = new Map<number, number[]>();
  for (const slot of periods(c.meeting.time) as number[]) {
    const day = Math.floor(slot / 32),
      period = (slot % 32) - 1;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(period);
  }
  const out: ClassBlock[] = [];
  for (const [day, list] of byDay) {
    list.sort((a, b) => a - b);
    let start = list[0],
      prev = list[0];
    for (const p of [...list.slice(1), Infinity]) {
      if (p === prev + 1) {
        prev = p;
        continue;
      }
      // 1교시 starts at 9시.
      out.push({
        name: c.name,
        code: c.code,
        campus: c.meeting.campus,
        day,
        start: start + 8,
        end: prev + 9,
      });
      start = prev = p;
    }
  }
  return out;
}

/**
 * The week's classes: courses of the running semester (taken or planned)
 * with a meeting time. During a break, or with none, the next planned
 * semester instead.
 */
export function weekClasses(d: Data, now = new Date()) {
  const term = currentTerm(now);
  const plan = activePlan(d);
  const all = [
    ...d.courses,
    ...plan.semesters.flatMap((s) => (s.leave ? [] : s.courses)),
  ];
  const pick = (y: number, t: string) =>
    all.filter((c) => c.year === y && c.term === t && c.meeting);
  let label = "",
    courses: Course[] = [];
  if (term) {
    courses = pick(term.year, term.term);
    label = term.year + "년 " + term.term;
  }
  if (!courses.length) {
    const next = upcoming(plan).find((s) => s.courses.some((c) => c.meeting));
    if (next) {
      courses = next.courses.filter((c) => c.meeting);
      label = next.year + "년 " + next.term + " (계획)";
    }
  }
  const seen = new Set<string>();
  courses = courses.filter((c) => !seen.has(c.code) && seen.add(c.code));
  return {
    label,
    live: !!term && label === term.year + "년 " + term.term,
    blocks: courses
      .flatMap(blocks)
      .sort((a, b) => a.day - b.day || a.start - b.start),
  };
}

export type NextClass =
  | { kind: "now"; block: ClassBlock; left: number }
  | { kind: "soon"; block: ClassBlock; left: number }
  | { kind: "later"; block: ClassBlock; daysAhead: number }
  | { kind: "none" };

/**
 * What to show as "다음 수업": the class running now, the next one today
 * (minutes until it starts), or the first class of a coming day.
 * `blocks` must be one week, sorted by day and start.
 */
export function nextClass(blocks: ClassBlock[], now = new Date()): NextClass {
  if (!blocks.length) return { kind: "none" };
  const { weekday, hour } = seoulNow(now);
  const minute = Math.floor(hour * 60 + 1e-6);
  for (const b of blocks.filter((b) => b.day === weekday)) {
    if (minute >= b.start * 60 && minute < b.end * 60)
      return { kind: "now", block: b, left: b.end * 60 - minute };
    if (minute < b.start * 60)
      return { kind: "soon", block: b, left: b.start * 60 - minute };
  }
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (weekday + ahead) % 7;
    const first = blocks.find((b) => b.day === day);
    if (first) return { kind: "later", block: first, daysAhead: ahead };
  }
  return { kind: "none" };
}

/** "1시간 5분", "40분". */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return (h ? h + "시간" : "") + (h && m ? " " : "") + (m || !h ? m + "분" : "");
}
