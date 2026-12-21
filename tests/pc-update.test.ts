import { expect, test } from "vitest";
import { gradSteps } from "@/lib/graduation";
import { advise } from "@/lib/server/advisor";
import { backup, restore } from "@/lib/cloudData";
import { emptyData } from "@/lib/initial";
import { ME } from "@/lib/me";
import type { Course } from "@/lib/types";
const data = { ...emptyData, profile: { ...emptyData.profile, ...ME } };
const f: Course = {
  id: "a",
  name: "전기전자종합설계",
  category: "전공필수",
  code: "EEE4610",
  year: 2025,
  term: "1학기",
  grade: "F",
  credits: 3,
  level: 4000,
};
const a = { ...f, id: "b", year: 2026, grade: "A0" };
const design = (...courses: Course[]) =>
  gradSteps({ ...data, courses }, { done: {} }).find((s) => s.id === "design")!;
test("설계 이수는 입력 순서와 재수강 표시에 무관하다", () => {
  for (const rows of [
    [f, a],
    [a, f],
    [f, { ...a, retake: true }],
  ]) {
    expect(design(...rows).auto).toBe(true);
    expect(design(...rows).detail).toContain("A0");
    expect(advise({ ...data, courses: rows }, "재수강")).not.toContain(
      "종합설계",
    );
  }
  expect(design({ ...a, accepted: false }).auto).toBe(false);
  expect(design({ ...f, grade: "C0" }, { ...a, grade: "F" }).auto).toBe(false);
  expect(design(f, { ...a, code: "ENG4005" }).auto).toBe(true);
});
test("체크리스트 백업 및 이전 백업 호환", () => {
  const next = {
    ...data,
    graduation: {
      term: "2027-02" as const,
      done: { apply: true },
      english: { test: "시험", date: "2026-01-01", score: "85" },
    },
  };
  for (const d of [data, next])
    expect(restore(backup(d, false), false)).toEqual(d);
});
