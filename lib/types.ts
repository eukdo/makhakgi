export const categories = [
  "전공기초",
  "전공필수",
  "전공선택",
  "공통기초",
  "필수교양",
  "선택교양",
  "일반선택",
  "미분류",
  "채플",
] as const;
export const grades = [
  "A+",
  "A0",
  "A-",
  "B+",
  "B0",
  "B-",
  "C+",
  "C0",
  "C-",
  "D+",
  "D0",
  "D-",
  "F",
  "P",
  "NP",
  "W",
  "이수 중",
  "인정",
] as const;
export const seasons = ["1학기", "여름학기", "2학기", "겨울학기"] as const;
export type Subject = {
  code: string;
  name: string;
  category: string;
  credits: number;
  level: number;
  area?: string;
  yearLevel?: number;
  offered?: string[];
  prereqs?: string[];
  department?: string;
};
export type Course = Subject & {
  meeting?: import("./timetable").Meeting;
  id: string;
  year: number;
  term: string;
  grade: string;
  retake?: boolean;
  accepted?: boolean;
  /** 현재 학과 전공 인정을 직접 지정. 비우면 학과 교과과정과 교차인정 규정으로 판단한다. */
  countsAsMajor?: boolean;
};
export type Profile = {
  school: string;
  department: string;
  year: number;
  track: string;
  scale: 4.3 | 4.5;
  transfer?: number;
  nickname?: string;
};
export type Semester = {
  id: string;
  year: number;
  term: string;
  limit: number;
  leave: boolean;
  courses: Course[];
};
export type Plan = { id: string; name: string; semesters: Semester[] };
export type Data = {
  graduation?: import("./graduation").GradState;
  profile: Profile;
  courses: Course[];
  plans: Plan[];
  active: string;
  target: number;
  /** 강의평 붙여넣기로 만든 과목 태그, 학정번호별. */
  instructorTags?: Record<string, Record<string, import("./course-tags").CourseTags>>;
  reviewTags?: Record<string, import("./course-tags").CourseTags>;
};
export type Result = {
  id: string;
  title: string;
  status: string;
  description: string;
  source: string;
  sources?: string[];
  verified: boolean;
  current: number;
  required: number;
  unit: string;
  courses: Course[];
  missing: string[];
};
export const initialProfile: Profile = {
  school: "연세대학교 신촌캠퍼스",
  department: "학과 미설정",
  year: new Date().getFullYear(),
  track: "단일전공",
  scale: 4.3,
};
// Name shown in the app chrome, as [name, suffix]. The suffix (admission
// year) stays visible when a long department name is cut. The login ID stays
// on the account screen only.
export function displayParts(p: Profile, fallback: string): [string, string] {
  const nickname = p.nickname?.trim();
  if (nickname) return [nickname, ""];
  if (p.department && p.department !== "학과 미설정" && p.year)
    return [p.department, `${String(p.year).slice(-2)}학번`];
  return [fallback, ""];
}
export function displayName(p: Profile, fallback: string) {
  return displayParts(p, fallback).filter(Boolean).join(" ");
}
export const uid = () => crypto.randomUUID();
export const termKey = (x: { year: number; term: string }) =>
  x.year * 4 + seasons.indexOf(x.term as (typeof seasons)[number]);
