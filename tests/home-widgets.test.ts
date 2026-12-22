import { describe, expect, it } from "vitest";
import { currentTerm, duration, nextClass, type ClassBlock } from "@/lib/today";
import {
  SHUTTLES,
  nextDepartures,
  nextFrom,
  shuttleFor,
  shuttleToday,
} from "@/lib/shuttle";
import {
  menuRange,
  parseMenuImages,
  parseMenuList,
  pickMenu,
} from "@/lib/meals";

// Korea time = UTC+9.
const kst = (iso: string) => new Date(Date.parse(iso + "+09:00"));
const block = (day: number, start: number, end: number, name = "회로이론") =>
  ({ name, code: "EEE2010", campus: "신촌", day, start, end }) as ClassBlock;

describe("다음 수업", () => {
  // 2026-12-16 is a Wednesday (day 2).
  const week = [block(0, 9, 11, "월"), block(2, 10, 12, "수1"), block(2, 15, 16, "수2")];
  it("counts down to the next class today", () => {
    const n = nextClass(week, kst("2026-12-16T09:20"));
    expect(n).toMatchObject({ kind: "soon", left: 40 });
    expect(n.kind !== "none" && n.block.name).toBe("수1");
  });
  it("shows the class running now with minutes left", () => {
    expect(nextClass(week, kst("2026-12-16T11:15"))).toMatchObject({
      kind: "now",
      left: 45,
    });
  });
  it("after the last class, points at the next day with classes", () => {
    const n = nextClass(week, kst("2026-12-16T17:00"));
    expect(n).toMatchObject({ kind: "later", daysAhead: 5 });
    expect(n.kind === "later" && n.block.name).toBe("월");
  });
  it("formats durations", () => {
    expect(duration(40)).toBe("40분");
    expect(duration(60)).toBe("1시간");
    expect(duration(65)).toBe("1시간 5분");
  });
});

describe("셔틀", () => {
  const s = SHUTTLES[0];
  it("lists the next departures on a weekday in term", () => {
    const t = shuttleToday(kst("2026-12-16T13:40"));
    expect(t.reason).toBeUndefined();
    expect(nextDepartures(t.schedule!, "신촌", t.minute, 3)).toEqual([
      "14:00",
      "14:30",
      "15:10",
    ]);
    expect(nextDepartures(t.schedule!, "국제", t.minute, 2)).toEqual([
      "14:30",
      "15:10",
    ]);
  });
  it("has no service on weekends or outside the timetable", () => {
    expect(shuttleToday(kst("2026-12-19T10:00")).reason).toBe("weekend");
    expect(shuttleToday(kst("2027-03-02T10:00")).reason).toBe("noSchedule");
    const winter = shuttleToday(kst("2026-12-28T10:00"));
    expect(winter.schedule?.label).toBe("2026학년도 겨울방학");
    expect(nextDepartures(winter.schedule!, "신촌", winter.minute)).toEqual([
      "11:00",
      "17:30",
    ]);
    expect(nextDepartures(winter.schedule!, "국제", winter.minute)).toEqual([
      "12:30",
      "17:30",
    ]);
  });
  it("lists 무악학사 loop trips, with 우정원 morning trips mixed in", () => {
    const t = shuttleToday(kst("2026-12-16T08:27"), "무악");
    expect(t.schedule?.route).toBe("무악");
    expect(nextFrom(t.schedule!, ["무악학사", "우정원"], t.minute, 4)).toEqual([
      { time: "08:30", stop: "우정원" },
      { time: "08:40", stop: "무악학사" },
      { time: "08:45", stop: "무악학사" },
      { time: "08:50", stop: "우정원" },
    ]);
    const night = shuttleToday(kst("2026-12-16T23:31"), "무악");
    expect(nextFrom(night.schedule!, ["백양누리"], night.minute)).toEqual([
      { time: "23:45", stop: "백양누리" },
    ]);
    // 13–18시 every 10 minutes from :05, both ends.
    expect(night.schedule!.departures.백양누리).toContain("18:55");
  });
  it("uses the official winter dorm schedule on both sides of Jan 20", () => {
    const dorm = (date: string) => shuttleToday(kst(date+"T08:00"), "무악");
    const morning = (date: string) => nextDepartures(dorm(date).schedule!, "무악학사", 480, 4);
    expect(morning("2026-12-22")[0]).toBe("09:15");
    expect(morning("2026-12-23")).toEqual(["08:05","08:10","08:20","08:25"]);
    expect(morning("2027-01-19")[0]).toBe("08:05");
    expect(morning("2027-01-20")).toEqual(["08:15","08:30","08:45","09:15"]);
    const s = dorm("2027-02-26").schedule!;
    expect(nextDepartures(s,"백양누리",480)).toEqual(["12:40","12:55","13:10"]);
    expect(nextDepartures(s,"무악학사",18*60+46)).toEqual(["20:35","20:45","21:05"]);
    expect(s.departures.무악학사?.at(-1)).toBe("23:37");
    expect(s.departures.백양누리?.at(-1)).toBe("23:45");
    expect(dorm("2026-12-25").reason).toBe("holiday");
    expect(dorm("2027-02-09").reason).toBe("holiday");
    expect(dorm("2027-02-27").reason).toBe("noSchedule");
  });
  it("picks the last shuttle that reaches a 국제캠 class in time", () => {
    // 13:00 class − 80 min ride → leave by 11:40 → 11:30.
    expect(shuttleFor(s, "신촌", 13 * 60)).toBe("11:30");
    expect(shuttleFor(s, "신촌", 13 * 60, 11 * 60 + 35)).toBeUndefined();
  });
});

describe("무악학사 주간식단", () => {
  const list = `
    <tr><td><a href="/board/?mode=V&amp;idx=9197&amp;id=foodbus&amp;p=1">[식당] 무악학사 식당 주간식단 (2026. 12. 21. ~ 12. 24.)</a></td></tr>
    <tr><td><a href="/board/?mode=V&amp;idx=9190&amp;id=foodbus&amp;p=1">2026년 겨울방학 무악2학사 학생식당 운영 시간 안내</a></td></tr>
    <tr><td><a href="/board/?mode=V&amp;idx=9188&amp;id=foodbus&amp;p=1">무악학사 식당 주간식단 (2026. 12. 14. ~ 12. 18.)</a></td></tr>
    <tr><td><a href="/board/?mode=V&amp;idx=9001&amp;id=foodbus&amp;p=1">무악학사 식당 주간식단 (2026. 12. 28. ~ 2027. 1. 2.)</a></td></tr>`;
  it("reads weekly menu posts and their dates", () => {
    const posts = parseMenuList(list);
    expect(posts.map((p) => p.idx)).toEqual(["9197", "9188", "9001"]);
    expect(posts[0]).toMatchObject({
      from: "2026-12-21",
      until: "2026-12-24",
      url: "https://dorm.yonsei.ac.kr/board/?mode=V&idx=9197&id=foodbus",
    });
    expect(posts[2]).toMatchObject({ until: "2027-01-02" });
    expect(menuRange("주간식단 (2026. 12. 28. ~ 1. 3.)").until).toBe(
      "2027-01-03",
    );
  });
  it("picks this week's post, else the coming week's", () => {
    const posts = parseMenuList(list);
    expect(pickMenu(posts, "2026-12-16")?.idx).toBe("9188");
    expect(pickMenu(posts, "2026-12-19")?.idx).toBe("9197");
    expect(pickMenu(posts, "2027-03-01")?.idx).toBe("9197");
  });
  it("finds menu images in a post", () => {
    expect(
      parseMenuImages(
        `<img src="/img/logo.png"><p><img alt="" src="/editorFile/2dd6d440.jpg" /></p>
         <img src="https://dorm.yonsei.ac.kr/editorFile/623e.JPG">`,
      ),
    ).toEqual([
      "https://dorm.yonsei.ac.kr/editorFile/2dd6d440.jpg",
      "https://dorm.yonsei.ac.kr/editorFile/623e.JPG",
    ]);
  });
});

describe("종강", () => {
  it("stops the running semester after finals", () => {
    expect(currentTerm(kst("2026-12-21T10:00"))).toEqual({ year: 2026, term: "2학기" });
    expect(currentTerm(kst("2026-12-22T10:00"))).toBeNull();
    expect(currentTerm(kst("2027-03-02T10:00"))).toEqual({ year: 2027, term: "1학기" });
  });
});
