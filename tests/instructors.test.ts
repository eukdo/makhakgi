import { expect, test } from "vitest";
import { instructors, parseSummary, tagsFor, withInstructor } from "@/lib/instructors";
import { normalize } from "@/lib/cloudData";
import { emptyData } from "./transcript";
import { scheduleFor } from "@/lib/timetable";

const course = { code: "EEE2010", name: "기초회로이론" };
test("교수별 태그를 별도 저장하고 연결된 예정 분반에서만 사용한다", () => {
  const base = parseSummary("평점 3.2", course);
  const first = parseSummary("평점 4.6\n과제 없음", course);
  const second = parseSummary("평점 4.1\n조모임 없음", course);
  const a = withInstructor({...emptyData, reviewTags:{EEE2010:base}}, course.code, "유기준", first);
  const b = normalize(withInstructor(a, course.code, "정성욱", second));
  expect(instructors(course.code, b.instructorTags?.EEE2010)).toHaveLength(4);
  const m = scheduleFor(2027,"1학기",{mode:"practice"})!.index.get(course.code)!.find(x=>x.section === "EEE2010-01-00")!;
  expect(tagsFor(b,course.code,m)?.rating).toBe(4.6);
  expect(tagsFor(b,course.code,{...m,source:"가져온 자료"})?.rating).toBe(3.2);
  const after = withInstructor(b,course.code,"유기준");
  expect(after.instructorTags?.EEE2010.정성욱.rating).toBe(4.1);
  expect(after.reviewTags?.EEE2010.rating).toBe(3.2);
  expect(()=>withInstructor(b,"BIZ1001","김교수",first)).toThrow();
});
test("요약 표의 최다 응답만 선택하고 동률이나 복수 선택은 비워 둔다", () => {
  const t = parseSummary("4.52\n(37개)\n과제\n없음\n8%\n보통\n90%\n많음\n2%\n조모임 없음 50% 보통 50% 많음 0%\n성적 너그러움 84% 보통 16%\n출결 전자출결 직접호명\n시험 두 번\n개인 메모", course);
  expect(t).toMatchObject({rating:4.52,reviews:37,homework:"보통",team:null,grading:"너그러움",attendance:null,exams:"두 번"});
  expect(JSON.stringify(t)).not.toContain("개인 메모");
});
