import { describe, expect, it } from "vitest";
import {
  chipsFor,
  guessCourse,
  readReviews,
  sectionMode,
  tagBonus,
  videoInfo,
} from "../lib/course-tags";
import { normalize } from "../lib/cloudData";
import { runPro } from "../lib/server/pro";
import type { Subject } from "../lib/types";

const course = { code: "CSI2103", name: "자료구조" };
// Shaped like a copied Everytime lecture page: summary rows, then reviews.
const page = `자료구조
강의평
4.42
과제
보통
조모임
없음
학점 비율
학점느님
출결
전자출결
시험 횟수
두 번
25년 1학기 수강자
설명을 정말 잘해 주시고 배울 점이 많아요. 강추합니다.
24년 2학기 수강자
학점 잘 주시고 과제도 부담 없어요. 꿀강`;

describe("readReviews", () => {
  it("reads Everytime summary rows and the average", () => {
    const t = readReviews(page, course);
    expect(t).toMatchObject({
      homework: "보통",
      team: "없음",
      grading: "너그러움",
      attendance: "전자출결",
      exams: "두 번",
      rating: 4.42,
      reviews: 2,
      honey: true,
      great: true,
      source: "rule",
    });
  });
  it("reads one-line labels and free text", () => {
    const t = readReviews(
      "과제 많음\n시험 횟수 세 번\n빡세고 힘들어요. 출석은 안 불러요. 녹강으로 진행돼요.",
      course,
    );
    expect(t.homework).toBe("많음");
    expect(t.exams).toBe("세 번");
    expect(t.attendance).toBe("반영안함");
    expect(t.video).toBe(true);
    expect(t.honey).toBe(false);
    expect(t.great).toBe(false);
  });
});

describe("guessCourse", () => {
  const subjects: Subject[] = [
    {
      code: "CSI2103",
      name: "자료구조",
      category: "전공필수",
      credits: 3,
      level: 2,
    },
    { code: "XYZ1000", name: "구조", category: "미분류", credits: 3, level: 1 },
    {
      code: "YCA1101",
      name: "기독교와세계문화",
      category: "필수교양",
      credits: 3,
      level: 1,
    },
  ];
  it("prefers the longest name near the top", () => {
    expect(guessCourse(page, subjects)[0].code).toBe("CSI2103");
  });
  it("lets a 학정번호 in the text win", () => {
    expect(guessCourse("YCA1101 자료구조 비교", subjects)[0].code).toBe(
      "YCA1101",
    );
  });
});

describe("동강 from 2027-1", () => {
  it("uses only current video information", () => {
    expect(sectionMode("2026-1학기", "YCA1101-12-00")).toBeUndefined();
    expect(sectionMode("2027-1학기", "AIC2100-01-00")).toBe("C3");
    expect(sectionMode("2027-1학기", "EEE2010-02-00")).toBe("B1");
    expect(videoInfo("EEE2010").blended).toBe(true);
    expect(videoInfo("CSI2103").known).toBe(false);
  });
  it("shows a 동강 chip without any review", () => {
    expect(
      chipsFor(undefined, videoInfo("AIC2100")).map((c) => c.label),
    ).toEqual(["동강"]);
  });
});

describe("tagBonus", () => {
  const t = readReviews(page, course);
  it("only counts what was asked for", () => {
    const none = { full: false, blended: false, known: false };
    expect(tagBonus(t, none, [])).toBe(0);
    expect(tagBonus(t, none, ["honey"])).toBeGreaterThan(0);
    expect(tagBonus(undefined, { ...none, full: true }, ["video"])).toBe(24);
  });
});

describe("storage and server", () => {
  const base = {
    profile: {
      school: "연세대학교 신촌캠퍼스",
      department: "학과 미설정",
      year: 2024,
      track: "단일전공",
      scale: 4.3,
    },
    courses: [],
    plans: [{ id: "p", name: "계획", semesters: [] }],
    active: "p",
    target: 4,
  };
  it("keeps tags through normalize and drops bad ones", () => {
    const tags = readReviews(page, course);
    expect(
      normalize({ ...base, reviewTags: { CSI2103: tags } }).reviewTags,
    ).toEqual({ CSI2103: tags });
    expect(() =>
      normalize({ ...base, reviewTags: { CSI2103: { ...tags, rating: 9 } } }),
    ).toThrow();
  });
  it("answers reviewTags with rules when no API key is set", async () => {
    const old = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const out = (await runPro({
      action: "reviewTags",
      text: page,
      code: "CSI2103",
      name: "자료구조",
    })) as { json: { tags: { source: string; grading: string } } };
    expect(out.json.tags.source).toBe("rule");
    expect(out.json.tags.grading).toBe("너그러움");
    if (old) process.env.ANTHROPIC_API_KEY = old;
  });
});
