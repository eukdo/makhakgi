import { seoulNow } from "./today";

export type ShuttleRoute = "국제캠" | "무악";
export type ShuttleStop = "신촌" | "국제" | "무악학사" | "우정원" | "백양누리";

/** The departure choices the widget offers; 무악학사 also lists 우정원 trips. */
export const SHUTTLE_FROM: {
  key: string;
  label: string;
  route: ShuttleRoute;
  stops: ShuttleStop[];
}[] = [
  { key: "신촌", label: "신촌 → 국제", route: "국제캠", stops: ["신촌"] },
  { key: "국제", label: "국제 → 신촌", route: "국제캠", stops: ["국제"] },
  { key: "무악", label: "무악 → 백양누리", route: "무악", stops: ["무악학사", "우정원"] },
  { key: "백양누리", label: "백양누리 → 무악", route: "무악", stops: ["백양누리"] },
];

/** One weekday timetable of a shuttle route. */
export type ShuttleSchedule = {
  route: ShuttleRoute;
  label: string;
  /** Inclusive, Korea time, YYYY-MM-DD. */
  from: string;
  until: string;
  /** Service end when morning departures change mid-season. */
  serviceUntil?: string;
  source: string;
  /** Shown under the times when part of the timetable could not be checked. */
  note?: string;
  /** Departure times "HH:MM" from each stop. */
  departures: Partial<Record<ShuttleStop, string[]>>;
};

// The dorm notice lists 08:xx departures only from Dec 23, with a change on Jan 20.
function winterDorm(from: string, until: string, morning: string[]): ShuttleSchedule {
  const afternoon = [13, 14, 15, 16, 17, 18];
  return {
    route: "무악",
    label: "2026학년도 겨울방학 생활관",
    from, until, serviceUntil: "2027-02-26",
    source: "https://dorm.yonsei.ac.kr/board/?id=foodbus&idx=9198&mode=V&p=1",
    note: (morning.length ? "" : "12월 22일 오전 8시대는 공지에 시간이 없습니다. ") +
      "오전은 무악학사 출발만 운행합니다. 백양누리 첫차는 12:40입니다.",
    departures: {
      무악학사: [
        ...morning,
        ...["09","10","11"].flatMap(h => ["15","30","45"].map(m => h + ":" + m)),
        "12:30", "12:45",
        ...afternoon.flatMap(h => ["00","15","30","45"].map(m => h + ":" + m)),
        "20:35", "20:45", "21:05", "21:15", "21:35", "21:45",
        "22:05", "22:10", "22:25", "22:30", "22:45", "22:50",
        "23:05", "23:07", "23:17", "23:22", "23:32", "23:37",
      ],
      백양누리: [
        "12:40", "12:55",
        ...afternoon.flatMap(h => ["10","25","40","55"].map(m => h + ":" + m)),
        "20:20", "20:30", "20:50", "21:00", "21:20", "21:30", "21:50",
        "22:00", "22:10", "22:20", "22:30", "22:40", "22:50",
        "23:00", "23:10", "23:15", "23:25", "23:30", "23:40", "23:45",
      ],
    },
  };
}

const winterHolidays = new Set(["2026-12-25", "2027-01-01", "2027-02-08", "2027-02-09"]);

/**
 * Official timetables from the school's notice board. Weekdays only; no
 * service on Saturdays, Sundays or public holidays.
 * 2026-2학기: https://www.yonsei.ac.kr/bbs/sc/58/943967/artclView.do
 * 2026 겨울방학: https://www.yonsei.ac.kr/bbs/sc/58/945030/artclView.do — the
 * web table lists 07:30·11:00·12:30·17:30 without a clean direction split
 * (the summer one had the same four); assumed the same from both campuses.
 * 17:30 from 국제 stops only at 연세대 정문.
 */
export const SHUTTLES: ShuttleSchedule[] = [
  {
    route: "국제캠",
    label: "2026학년도 2학기",
    from: "2026-09-01",
    until: "2026-12-21",
    source: "https://www.yonsei.ac.kr/bbs/sc/58/943967/artclView.do",
    departures: {
      신촌: [
        "07:00", "07:20", "07:40", "08:30", "09:30", "10:30", "11:30",
        "12:30", "13:30", "14:00", "14:30", "15:10", "16:30", "17:00",
        "17:30", "18:00", "18:20", "18:30", "19:00", "19:20", "20:00",
        "21:00", "22:00", "22:50",
      ],
      국제: [
        "07:00", "07:20", "07:40", "08:10", "08:30", "09:30", "10:30",
        "11:30", "12:30", "13:30", "14:30", "15:10", "16:10", "16:30",
        "16:50", "17:00", "17:40", "18:10", "18:30", "19:00", "19:40",
        "20:00", "20:30", "20:50",
      ],
    },
  },
  {
    route: "국제캠",
    label: "2026학년도 겨울방학",
    from: "2026-12-22",
    until: "2027-02-26",
    source: "https://www.yonsei.ac.kr/bbs/sc/58/945030/artclView.do",
    note: "국제 17:30 출발은 연세대 정문에만 내려요. 방학엔 포털에서 좌석 예약이 필요해요.",
    departures: {
      신촌: ["07:30", "11:00", "12:30", "17:30"],
      국제: ["07:30", "11:00", "12:30", "17:30"],
    },
  },
  {
    // 생활관 홈페이지 셔틀 안내 (학기 중, 2026-12-19 user's screenshots).
    // Morning: 무악학사·우정원 → 백양누리 only. Loop 무악학사 → 우정원 → 성암관 →
    // 경영관 → 백양누리 → 경영관 → 성암관 → 아식설계연구소 → 무악학사.
    route: "무악",
    label: "2026학년도 2학기 생활관",
    from: "2026-09-01",
    until: "2026-12-21",
    source: "https://dorm.yonsei.ac.kr/board/?mode=V&idx=9142&id=foodbus",
    note: "방학에는 학사 게시판 일정을 따라요.",
    departures: {
      무악학사: [
        ...["08:05", "08:10", "08:20", "08:25", "08:40", "08:45"],
        ...["12:35", "12:45", "12:55"],
        ...[13, 14, 15, 16, 17, 18].flatMap((h) =>
          ["05", "15", "25", "35", "45", "55"].map((m) => h + ":" + m),
        ),
        ...["20:45", "21:15", "21:45", "22:10", "22:30", "22:50", "23:07", "23:22", "23:37"],
      ],
      우정원: ["08:30", "08:50", "09:05"],
      백양누리: [
        ...["12:35", "12:45", "12:55"],
        ...[13, 14, 15, 16, 17, 18].flatMap((h) =>
          ["05", "15", "25", "35", "45", "55"].map((m) => h + ":" + m),
        ),
        ...["20:30", "21:00", "21:30", "22:00", "22:20", "22:40", "23:00", "23:15", "23:30", "23:45"],
      ],
    },
  },
  winterDorm("2026-12-22", "2026-12-22", []),
  winterDorm("2026-12-23", "2027-01-19", [
    "08:05", "08:10", "08:20", "08:25", "08:35", "08:40", "08:45",
  ]),
  winterDorm("2027-01-20", "2027-02-26", ["08:15", "08:30", "08:45"]),
];

/** Seat reservation and the latest timetables. */
export const SHUTTLE_LINKS = {
  notices: "https://www.yonsei.ac.kr/sc/363/subview.do",
  reserve: "https://www.yonsei.ac.kr/sc/364/subview.do",
};

/** A shuttle takes about 70 minutes between campuses; plan 80 with walking. */
export const RIDE_MINUTES = 80;

export const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

const isoDate = (n: ReturnType<typeof seoulNow>) =>
  n.year +
  "-" +
  String(n.month).padStart(2, "0") +
  "-" +
  String(n.date).padStart(2, "0");

/** The timetable of `route` in force today, or why there is none. */
export function shuttleToday(now = new Date(), route: ShuttleRoute = "국제캠") {
  const n = seoulNow(now);
  const today = isoDate(n);
  const schedule = SHUTTLES.find(
    (s) => s.route === route && s.from <= today && today <= s.until,
  );
  if (!schedule)
    return { schedule: undefined, reason: "noSchedule" as const, minute: 0 };
  if (winterHolidays.has(today)) return { schedule, reason: "holiday" as const, minute: 0 };
  if (n.weekday > 4) return { schedule, reason: "weekend" as const, minute: 0 };
  return {
    schedule,
    reason: undefined,
    minute: Math.floor(n.hour * 60 + 1e-6),
  };
}

/** The next `count` departures from `from` after `minute` (minutes since 0시). */
export function nextDepartures(
  schedule: ShuttleSchedule,
  from: ShuttleStop,
  minute: number,
  count = 3,
) {
  return (schedule.departures[from] ?? [])
    .filter((t) => toMinutes(t) >= minute)
    .slice(0, count);
}

/** The next `count` departures from any of `stops`, tagged with their stop. */
export function nextFrom(
  schedule: ShuttleSchedule,
  stops: ShuttleStop[],
  minute: number,
  count = 4,
) {
  return stops
    .flatMap((stop) =>
      (schedule.departures[stop] ?? []).map((time) => ({ time, stop })),
    )
    .filter((d) => toMinutes(d.time) >= minute)
    .sort((a, b) => toMinutes(a.time) - toMinutes(b.time))
    .slice(0, count);
}

/**
 * The last departure from `from` that still reaches the other campus by
 * `classStart` (minutes since 0시), and not before `minute`.
 */
export function shuttleFor(
  schedule: ShuttleSchedule,
  from: ShuttleStop,
  classStart: number,
  minute = 0,
) {
  const fit = (schedule.departures[from] ?? []).filter(
    (t) => toMinutes(t) >= minute && toMinutes(t) + RIDE_MINUTES <= classStart,
  );
  return fit.at(-1);
}
