import { expect, test } from "vitest";
import { emptyData, sample } from "./transcript";
import { design } from "@/lib/server/design";
import { normalize } from "@/lib/cloudData";
import { periods, parseSectionTable } from "@/lib/section-rows.mjs";
import {
  arrange,
  bestArrangements,
  weekStats,
  scheduleFor,
  collisionWarnings,
  offeredTerms,
  sectionChoices,
  timetablePool,
  type SectionRow,
} from "@/lib/timetable";
import { planned } from "@/lib/academic";
import { spring } from "@/lib/spring-2027";
import { linksFrom } from "../server/yonsei.mjs";
const options = {
  start: { year: 2027, term: "1학기" },
  count: 1,
  limit: 18,
  interests: ["문학과 창작"],
  useGrades: false,
  extend: false,
};
test("연세포탈 이론·실습 및 복수 요일을 모두 보존하고 불완전한 표기는 거절", () => {
  expect(periods("월7,8,수8")).toEqual([8, 9, 73]);
  expect(periods("화9,10(화11,12)")).toEqual([42, 43, 44, 45]);
  expect(periods("(월5,6)/수5,6")).toEqual([6, 7, 70, 71]);
  expect(periods("화5/목-1,0")).toEqual([38, 96, 97]);
  for (const s of ["", "미정", "월1,2/시간미정", "수25", "월3(화5", "월10:00"])
    expect(periods(s)).toEqual([]);
});
test("연세포탈 표의 복합 학정번호와 폐강 구분, 학부대학 엑셀의 분리된 실습분반을 판독", () => {
  const data = parseSectionTable([
    ["학기", "캠퍼스", "학정번호-분반-실습", "학점", "폐강 여부", "강의시간"],
    ["2027-1학기", "신촌", "EEE2010-01-00", "3", "", "수3,4"],
    ["2027-1학기", "신촌", "EEE2010-02-00", "3", "폐강", "화5"],
    ["2027-1학기", "국제", "EEE2010-03-00", "3", "", "추후공지"],
  ]);
  expect(data).toEqual([["2027-1학기", "EEE2010-01-00", 3, "신촌", "수3,4"]]);
  expect(
    parseSectionTable(
      [
        ["학정번호", "분반", "실습", "학점", "캠퍼스", "강의시간", "강의시간"],
        ["YCD1103", "3", "1", "3", "국제", "화5/목4,5", "anytime"],
      ],
      "2026-2학기",
    ),
  ).toEqual([["2026-2학기", "YCD1103-03-01", 3, "국제", "화5/목4,5"]]);
  expect(
    linksFrom(
      '<a data-article-no="15037"><span class="b-title">2026-2학기 신촌캠퍼스 개설 교양교과목 강의유형 및 강의시간 공지</span></a>',
    ),
  ).toEqual([{ id: "15037", campus: "신촌", term: "2026-2학기" }]);
});
test("첫 분반이 실습과 충돌하면 앞서 고른 과목의 분반도 교체", () => {
  const imported: SectionRow[] = [
    ["2027-1학기", "EEE2010-01-00", 3, "신촌", "월1(화3)"],
    ["2027-1학기", "EEE2010-02-00", 3, "신촌", "수1"],
    ["2027-1학기", "EEE2030-01-00", 3, "신촌", "화3"],
    ["2027-1학기", "EEE2030-02-00", 3, "신촌", "월1"],
  ];
  const subjects = ["EEE2010", "EEE2030"].map((code) => ({
    ...sample.courses[0],
    code,
    credits: 3,
  }));
  const data = scheduleFor(2027, "1학기", { mode: "only", imported })!;
  expect(arrange(subjects, data)?.[0].section).toBe("EEE2010-02-00");
  expect(
    arrange(
      subjects,
      scheduleFor(2027, "1학기", {
        mode: "only",
        imported,
        unavailable: "수1",
      })!,
    ),
  ).toBeUndefined();
  expect(
    scheduleFor(2027, "2학기", { mode: "only", imported }),
  ).toBeUndefined();
});
test("2027-1 개설 예정 자료에서 전공·교양을 혼합하고 금지 시간, 캠퍼스 및 저장 후 충돌 검증", () => {
  const rows = spring.filter(r => r.usable);
  expect(rows).toHaveLength(1692);
  const d = {
    ...emptyData,
    courses: sample.courses.filter((c) => c.year < 2026),
  };
  const result = design(d, {
    ...options,
    timetable: { mode: "practice", campus: "신촌", unavailable: "월1,2/금5" },
  });
  const restored = normalize({
    ...d,
    plans: [result.plan],
    active: result.plan.id,
  });
  expect(result.chosen).toHaveLength(1);
  for (const semester of restored.plans[0].semesters) {
    expect(collisionWarnings(semester.courses)).toEqual([]);
    expect(semester.courses.some((c) => c.category.startsWith("전공"))).toBe(
      true,
    );
    expect(semester.courses.some((c) => c.category.includes("교양"))).toBe(
      true,
    );
    for (const c of semester.courses) {
      const m = c.meeting!;
      expect(m.campus).toBe("신촌");
      expect(
        rows.some(
          (r) =>
            m.source === "개설 예정" && m.sourceTerm === c.year + "-" + c.term &&
            r.section === m.section &&
            r.time === m.time,
        ),
      ).toBe(true);
      expect(
        periods(m.time).some((n: number) => periods("월1,2/금5").includes(n)),
      ).toBe(false);
    }
  }
});
test("미공개 학기를 실제 개설로 간주하지 않으며 2027년 동학기 모의 계획을 구분", () => {
  const opt = { ...options, start: { year: 2028, term: "1학기" }, count: 1 };
  expect(() => design(sample, { ...opt, timetable: { mode: "only" } })).toThrow(
    /분반 자료가 없습니다/,
  );
  const simulated = design(sample, { ...opt, timetable: { mode: "practice" } });
  expect(simulated.chosen.length).toBe(1);
  expect(
    planned(simulated.plan).every(
      (c) => c.meeting?.sourceTerm === "2027-1학기",
    ),
  ).toBe(true);
  const projected = design(sample, { ...opt, timetable: { mode: "auto" } });
  expect(projected.scheduleNotes.join("")).toContain("미확인");
  expect(planned(projected.plan).some((c) => c.meeting)).toBe(false);
});

test("강의 정보는 최신 학기부터 보여 주고 실시간 교양 공지가 같은 학기 편람을 대신함", async () => {
  const { offerings } = await import("@/lib/timetable");
  const bundledTerms = offerings("ANT2101").map((o) => o.term);
  expect(bundledTerms).toEqual(["2027-1학기"]);
  const live: SectionRow[] = [
    ["2026-1학기", "ANT2101-02-00", 3, "신촌", "화1,2,3"],
    ["2027-1학기", "ANT2101-01-00", 3, "신촌", "월1,2,3"],
    ["2027-1학기", "ANT9999-01-00", 3, "신촌", "월1,2,3"],
  ];
  const list = offerings("ant2101", live);
  expect(list.map((o) => o.term)).toEqual([...new Set(["2027-1학기", ...bundledTerms])]);
  expect(list[0]).toMatchObject({ source: "교양 공지", sections: [{ section: "ANT2101-01-00" }] });
  expect(offerings("ZZZ0000")).toEqual([]);
});

const subjectsFor = (codes: string[]) =>
  codes.map((code) => ({ ...sample.courses[0], code, credits: 3 }));
test("같은 날 신촌과 국제 캠퍼스 수업을 함께 배정하지 않는다", () => {
  const imported: SectionRow[] = [
    ["2027-1학기", "EEE2010-01-00", 3, "신촌", "월1,2,3"],
    ["2027-1학기", "EEE2030-01-00", 3, "국제", "월5,6,7"],
    ["2027-1학기", "EEE2030-02-00", 3, "국제", "화5,6,7"],
  ];
  const data = scheduleFor(2027, "1학기", { mode: "only", imported })!;
  const week = arrange(subjectsFor(["EEE2010", "EEE2030"]), data)!;
  expect(week.map((m) => m.section)).toEqual(["EEE2010-01-00", "EEE2030-02-00"]);
  expect(weekStats(week).moves).toBe(0);
  const only = scheduleFor(2027, "1학기", {
    mode: "only",
    imported: imported.slice(0, 2),
  })!;
  expect(arrange(subjectsFor(["EEE2010", "EEE2030"]), only)).toBeUndefined();
});
test("공강 요일·시작 시각은 지키고 스타일에 따라 몰아 듣기와 균형 배치를 고른다", () => {
  const imported: SectionRow[] = [
    ["2027-1학기", "EEE2010-01-00", 3, "신촌", "월2,3,4"],
    ["2027-1학기", "EEE2030-01-00", 3, "신촌", "월5,6,7"],
    ["2027-1학기", "EEE2030-02-00", 3, "신촌", "화2,3,4"],
    ["2027-1학기", "EEE2040-01-00", 3, "신촌", "금2,3,4"],
    ["2027-1학기", "EEE2040-02-00", 3, "신촌", "월1,2,3"],
    ["2027-1학기", "EEE2060-01-00", 3, "신촌", "수1,2,3"],
  ];
  const codes = subjectsFor(["EEE2010", "EEE2030"]);
  const compact = scheduleFor(2027, "1학기", { mode: "only", imported, style: "compact" })!;
  const balanced = scheduleFor(2027, "1학기", { mode: "only", imported, style: "balanced" })!;
  const [tight] = bestArrangements(codes, compact);
  const [even] = bestArrangements(codes, balanced);
  expect(weekStats(tight.meetings).days).toEqual(["월"]);
  expect(weekStats(even.meetings).days).toEqual(["월", "화"]);
  expect(bestArrangements(codes, balanced).map((w) => w.cost)).toEqual(
    [...bestArrangements(codes, balanced).map((w) => w.cost)].sort((a, b) => a - b),
  );
  const prefs = scheduleFor(2027, "1학기", {
    mode: "only",
    imported,
    freeDays: ["금"],
    startAfter: 2,
  })!;
  expect(prefs.index.get("EEE2040")).toBeUndefined();
  expect(prefs.excluded.has("EEE2040")).toBe(true);
  expect(prefs.index.has("EEE2060")).toBe(false);
  expect(prefs.index.get("EEE2010")!.map((x) => x.section)).toEqual(["EEE2010-01-00"]);
});
test("AI 설계는 학기마다 겹치지 않는 시간표 후보를 비용 순으로 제시하고 선호 조건을 지킨다", () => {
  const d = { ...emptyData, courses: sample.courses.filter((c) => c.year < 2026) };
  const result = design(d, {
    ...options,
    timetable: { mode: "practice", freeDays: ["금"], startAfter: 2, endBefore: 9, style: "compact" },
  });
  expect(result.chosen.length).toBe(1);
  for (const s of result.chosen) {
    const weeks = result.alternatives[s.id];
    expect(weeks.length).toBeGreaterThan(0);
    expect(weeks.map((w) => w.cost)).toEqual([...weeks.map((w) => w.cost)].sort((a, b) => a - b));
    expect(s.courses.map((c) => c.meeting?.section)).toEqual(weeks[0].meetings.map((m) => m.section));
    for (const w of weeks) {
      const stats = weekStats(w.meetings);
      expect(stats.days).not.toContain("금");
      expect(stats.first).toBeGreaterThanOrEqual(2);
      expect(stats.last).toBeLessThanOrEqual(9);
      expect(stats.moves).toBe(0);
      expect(collisionWarnings(s.courses.map((c, i) => ({ ...c, meeting: w.meetings[i] })))).toEqual([]);
    }
  }
});
test("이수학년이 없는 전공기초는 1학년 첫 학기부터 추천하고 1학년은 국제캠퍼스 분반을 우선", () => {
  const d = { ...emptyData, profile: { ...emptyData.profile, year: 2026 } };
  const result = design(d, {
    ...options,
    interests: [],
    timetable: { mode: "practice", campus: "auto" },
  });
  const first = result.chosen[0];
  const ece = first.courses.find((c) => c.code === "EEE2113");
  expect(ece?.category).toBe("전공기초");
  expect(ece?.meeting?.campus).toBe("국제");
  const international = first.courses.filter(c => c.meeting?.campus === "국제");
  expect(international.length).toBeGreaterThan(first.courses.length / 2);
  expect(weekStats(first.courses.map(c => c.meeting!)).moves).toBe(0);
});

test("예정 자료는 2026년 분반을 노출하지 않고 동영상 중 필수 시간만 배정한다", () => {
  const notices: SectionRow[] = [["2026-1학기", "EEE2010-01-00", 3, "신촌", "월1"]];
  expect(scheduleFor(2026, "1학기", { mode: "practice", notices })).toBeUndefined();
  expect(scheduleFor(2027, "2학기", { mode: "practice" })).toBeUndefined();
  expect([...offeredTerms("EEE2010")]).toEqual([["2027-1학기", 4]]);
  const schedule = scheduleFor(2027, "1학기", { mode: "auto", notices })!;
  expect(schedule.provisional).toBe(true);
  expect(schedule.index.get("EEE2010")?.find(m => m.section === "EEE2010-02-00")?.time).toBe("월3");
  expect(schedule.index.get("AIC2100")?.[0].time).toBe("목10/목11/목12");
  expect(schedule.index.has("ANT1001")).toBe(false);
  expect(arrange(subjectsFor(["ATM4114"]), schedule)).toBeUndefined();
});

test("대관 학점 누락 873분반 모두 직접 선택 가능하고 자동 배정은 검증된 학점만 사용한다", () => {
  const schedule = scheduleFor(2027, "1학기", { mode: "practice", weekend: true })!;
  const missing = spring.filter(s => s.missingInSource);
  expect(missing).toHaveLength(873);
  expect(missing.filter(r => r.creditYear)).toHaveLength(369);
  const visible = new Set([...schedule.index.keys()].flatMap(code =>
    sectionChoices(schedule, code, []).map(x => x.meeting.section)));
  expect(missing.filter(s => !visible.has(s.section))).toEqual([]);
  const choices = sectionChoices(schedule, "MAT2017", []);
  expect(choices.map(x => [x.meeting.section, x.meeting.time, x.credits])).toEqual([
    ["MAT2017-01-00", "화4/목5/목6", 3],
    ["MAT2017-02-00", "월1/월2/수2", 3],
  ]);
  expect(arrange(subjectsFor(["MAT2017"]),schedule)).toHaveLength(1);
  expect(sectionChoices(schedule, "MAT2016", [])).toHaveLength(17);
  const manual = subjectsFor(["BIO1102"]);
  expect(timetablePool(manual, schedule, false)).toEqual([]);
  expect(arrange(manual,schedule)).toBeUndefined();
  expect(arrange(manual,schedule,new Map([["BIO1102","BIO1102-01-00"]]))?.[0].time).toBe("월3/월4");
  expect(periods("월20:30~22:00")).toEqual(periods("월12,13"));
  expect(periods("토13:20~14:00/토14:00~15:00")).toEqual(periods("토5,6"));
});
