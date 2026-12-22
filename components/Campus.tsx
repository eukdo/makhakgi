"use client";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bus,
  CalendarClock,
  Clock,
  ExternalLink,
  MapPin,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  UtensilsCrossed,
} from "lucide-react";
import { evaluate } from "@/lib/engine";
import { Head } from "@/components/ui";
import { Overview } from "@/components/Dashboard";
import { useNotices } from "@/lib/use-notices";
import {
  TOPICS,
  NOTICE_PAGE,
  daysUntil,
  nextDeadline,
  seoulToday,
  upcoming,
  type Notice,
} from "@/lib/notices";
import { YONSEI_LINKS } from "@/lib/yonsei-links";
import { openTasks, useLearnUs, type LearnUsTask } from "@/lib/learnus";
import { desktop } from "@/lib/desktop";
import { DesktopTools, ServiceFinder } from "@/components/Desktop";
import { diffNotices, readSeen, writeSeen, type Seen } from "@/lib/notice-watch";
import {
  duration,
  greeting,
  nextClass,
  seoulNow,
  weekClasses,
  type ClassBlock,
} from "@/lib/today";
import {
  RIDE_MINUTES,
  SHUTTLE_LINKS,
  SHUTTLE_FROM,
  nextFrom,
  shuttleFor,
  shuttleToday,
  toMinutes,
} from "@/lib/shuttle";
import { MENU_LINKS } from "@/lib/meals";
import { useWeeklyMenu } from "@/lib/use-meals";
import { hallsOn } from "@/lib/campus-menu";
import { useCampusMenu } from "@/lib/use-campus-menu";
import { useRooms } from "@/lib/rooms";
import { activePlan, upcoming as upcomingTerms } from "@/lib/academic";
import {
  DEFAULT_CAP,
  DEFAULT_TOTAL,
  planMileage,
  type MileageCourse,
} from "@/lib/mileage";
import { uid, type Data } from "@/lib/types";
import "./campus.css";

const DAYS = "월화수목금토일";
export const dday = (left: number) => (left === 0 ? "오늘" : "D-" + left);
export const shortDate = (date: string) => {
  const [, m, d] = date.split("-").map(Number);
  const w = DAYS[(new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7];
  return m + "." + d + " (" + w + ")";
};
const hhmm = (h: number) => hhmmMin(Math.round(h * 60));
const hhmmMin = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");

export function NoticeError({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return (
    <div className="hint warning row campus-error" role="status">
      <TriangleAlert size={16} />
      <span className="flex-1">{error}</span>
      <button className="btn" onClick={retry}>
        다시 시도
      </button>
    </div>
  );
}

type DeadlineItem = {
  key: string;
  left: number;
  date: string;
  sort: string;
  title: string;
  sub: string;
  url: string;
  learnus?: boolean;
};

/** Notice deadlines plus LearnUs tasks the desktop app read on this device. */
export function deadlineItems(notices: Notice[], tasks: LearnUsTask[], days: number, now = Date.now()) {
  const today = seoulToday(new Date(now));
  const fromNotices = upcoming(notices, today, days).map(
    (x): DeadlineItem => ({
      key: x.notice.id + x.date,
      left: x.left,
      date: x.date,
      sort: x.date + " 99",
      title: x.notice.title,
      sub: shortDate(x.date) + " 마감 · " + x.notice.publisher,
      url: x.notice.url,
    }),
  );
  const fromLearnUs = openTasks(tasks, now, days).map(
    (t): DeadlineItem => ({
      key: "l" + t.id,
      left: daysUntil(t.date, today),
      date: t.date,
      sort: t.date + " " + t.time,
      title: t.name,
      sub: `${shortDate(t.date)} ${t.time} 마감 · LearnUs ${t.kind}${t.course ? " · " + t.course : ""}`,
      url: t.url ?? "https://ys.learnus.org/",
      learnus: true,
    }),
  );
  return [...fromLearnUs, ...fromNotices].sort((a, b) => a.sort.localeCompare(b.sort) || a.title.localeCompare(b.title));
}

function DeadlineList({
  notices,
  limit,
  days = 45,
}: {
  notices: Notice[];
  limit?: number;
  days?: number;
}) {
  const { tasks } = useLearnUs();
  const list = deadlineItems(notices, tasks, days);
  const shown = limit ? list.slice(0, limit) : list;
  if (!list.length)
    return (
      <p className="muted">공지에서 {days}일 안의 마감일을 찾지 못했어요.</p>
    );
  return (
    <ul className="deadline-list">
      {shown.map((x) => (
        <li key={x.key}>
          <a
            href={x.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              // In the desktop app LearnUs opens in the signed-in school window.
              const d = desktop();
              if (x.learnus && d) {
                e.preventDefault();
                d.open(x.url, x.title);
              }
            }}
          >
            <span className={"dday" + (x.left <= 3 ? " soon" : "")}>
              {dday(x.left)}
            </span>
            <span className="deadline-body">
              <b>
                {x.learnus && <i className="topic notice-mark">LearnUs</i>}
                {x.title}
              </b>
              <small>{x.sub}</small>
            </span>
            <ArrowUpRight size={15} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function NoticeRow({ n, mark }: { n: Notice; mark?: "새" | "수정" }) {
  const today = seoulToday();
  const next = nextDeadline(n, today);
  return (
    <li>
      <a href={n.url} target="_blank" rel="noreferrer" className="notice-row">
        <span className="notice-main">
          <b>
            {mark && <i className={"topic notice-mark" + (mark === "새" ? " new" : "")}>{mark}</i>}
            {n.title}
          </b>
          <small>
            {n.publisher} · {n.published.slice(5, 10).replace("-", ".")}
            {n.topics.slice(0, 2).map((t) => (
              <i key={t} className="topic">
                {t}
              </i>
            ))}
          </small>
        </span>
        {next && (
          <span className={"dday" + (next.left <= 3 ? " soon" : "")}>
            {dday(next.left)}
          </span>
        )}
      </a>
    </li>
  );
}

function WeekGrid({ blocks, today }: { blocks: ClassBlock[]; today: number }) {
  const lastDay = blocks.some((b) => b.day === 5) ? 6 : 5;
  const start = Math.min(9, ...blocks.map((b) => b.start));
  const end = Math.max(18, ...blocks.map((b) => b.end));
  const hour = 34;
  return (
    <div
      className="mini-week"
      style={{ gridTemplateColumns: `30px repeat(${lastDay}, 1fr)` }}
    >
      <span />
      {Array.from(DAYS.slice(0, lastDay)).map((d, i) => (
        <span key={d} className={"mini-day" + (i === today ? " today" : "")}>
          {d}
        </span>
      ))}
      <div className="mini-hours" style={{ height: (end - start) * hour }}>
        {Array.from({ length: end - start }, (_, i) => (
          <small key={i} style={{ top: i * hour }}>
            {start + i}
          </small>
        ))}
      </div>
      {Array.from({ length: lastDay }, (_, day) => (
        <div
          key={day}
          className={"mini-col" + (day === today ? " today" : "")}
          style={{ height: (end - start) * hour }}
        >
          {blocks
            .filter((b) => b.day === day)
            .map((b) => (
              <span
                key={b.code + b.start}
                className="mini-block"
                style={{
                  top: (b.start - start) * hour,
                  height: (b.end - b.start) * hour - 2,
                }}
                title={b.name + " " + hhmm(b.start) + "–" + hhmm(b.end)}
              >
                {b.name}
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

/** Re-renders every 30 seconds so countdowns stay current. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function RoomField({
  code,
  name,
  room,
  setRoom,
}: {
  code: string;
  name: string;
  room?: string;
  setRoom: (code: string, room: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          setRoom(code, String(new FormData(e.currentTarget).get("room")));
          setEditing(false);
        }}
      >
        <input
          name="room"
          defaultValue={room}
          placeholder="예: 제1공학관 B039"
          aria-label={name + " 강의실"}
          maxLength={40}
          autoFocus
          onBlur={(e) => {
            setRoom(code, e.currentTarget.value);
            setEditing(false);
          }}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        />
      </form>
    );
  return (
    <button
      className={"room-chip" + (room ? "" : " empty")}
      onClick={() => setEditing(true)}
      aria-label={name + (room ? " 강의실 " + room + " 고치기" : " 강의실 입력")}
    >
      <MapPin size={13} />
      {room || "강의실 입력"}
    </button>
  );
}

function NextUp({
  blocks,
  now,
  rooms,
}: {
  blocks: ClassBlock[];
  now: Date;
  rooms: Record<string, string>;
}) {
  const next = nextClass(blocks, now);
  if (next.kind === "none") return null;
  const b = next.block;
  const where = [rooms[b.code], b.campus].filter(Boolean).join(" · ");
  const lead =
    next.kind === "now"
      ? "수업 중 · " + duration(next.left) + " 남음"
      : next.kind === "soon"
        ? duration(next.left) + " 뒤 시작"
        : (next.daysAhead === 1 ? "내일" : DAYS[b.day] + "요일") +
          " " +
          hhmm(b.start);
  return (
    <div className={"next-up " + next.kind} role="status">
      <small>{next.kind === "now" ? "지금 수업" : "다음 수업"}</small>
      <b>{b.name}</b>
      <span>
        <Clock size={14} /> {lead}
        {where && (
          <>
            <MapPin size={14} /> {where}
          </>
        )}
      </span>
    </div>
  );
}

function TodayClasses({ data, go }: { data: Data; go: (i: number) => void }) {
  const now = useNow();
  const today = seoulNow(now);
  const week = weekClasses(data, now);
  const { rooms, setRoom } = useRooms();
  const todays = week.live
    ? week.blocks.filter((b) => b.day === today.weekday)
    : [];
  return (
    <section className="panel today-classes">
      <Head title={week.live ? "오늘 수업" : "시간표"} action={() => go(3)} />
      {!week.blocks.length ? (
        <div className="empty-mini">
          <p className="muted">시간이 정해진 수업이 아직 없어요.</p>
          <button className="btn" onClick={() => go(3)}>
            <Plus size={15} /> 수강 계획에서 분반 고르기
          </button>
        </div>
      ) : (
        <>
          {week.live && <NextUp blocks={week.blocks} now={now} rooms={rooms} />}
          {week.live && (
            <ul className="class-list">
              {todays.length ? (
                todays.map((b) => {
                  const state =
                    today.hour >= b.end
                      ? "done"
                      : today.hour >= b.start
                        ? "now"
                        : "";
                  return (
                    <li key={b.code + b.start} className={state}>
                      <span className="class-time">
                        {hhmm(b.start)}
                        <small>{hhmm(b.end)}</small>
                      </span>
                      <span>
                        <b>{b.name}</b>
                        <small>
                          {b.code} · {b.campus}
                          {state === "now"
                            ? " · 수업 중"
                            : state === "done"
                              ? " · 끝남"
                              : ""}
                        </small>
                      </span>
                      <RoomField
                        code={b.code}
                        name={b.name}
                        room={rooms[b.code]}
                        setRoom={setRoom}
                      />
                    </li>
                  );
                })
              ) : (
                <li className="muted">오늘은 수업이 없어요.</li>
              )}
            </ul>
          )}
          <p className="muted week-label">{week.label}</p>
          <WeekGrid
            blocks={week.blocks}
            today={week.live ? today.weekday : -1}
          />
        </>
      )}
    </section>
  );
}

const SHUTTLE_KEY = "makhakgi.shuttle";

function ShuttlePanel({ data, notices }: { data: Data; notices: Notice[] }) {
  const now = useNow();
  const [fromKey, setFromKey] = useState("신촌");
  useEffect(() => {
    const saved = localStorage.getItem(SHUTTLE_KEY);
    if (saved && SHUTTLE_FROM.some((f) => f.key === saved)) setFromKey(saved);
  }, []);
  const choose = (key: string) => {
    setFromKey(key);
    localStorage.setItem(SHUTTLE_KEY, key);
  };
  const from = SHUTTLE_FROM.find((f) => f.key === fromKey) ?? SHUTTLE_FROM[0];
  const intercampus = from.route === "국제캠";
  const today = shuttleToday(now, from.route);
  const campus = shuttleToday(now, "국제캠");
  const week = weekClasses(data, now);
  const { weekday } = seoulNow(now);
  const latest = notices.find((n) => /셔틀/.test(n.title));
  // A class at 국제캠퍼스 today: the last shuttle that still makes it.
  const away = week.live
    ? week.blocks.find((b) => b.day === weekday && b.campus === "국제")
    : undefined;
  const catchIt =
    away && campus.schedule && !campus.reason
      ? shuttleFor(campus.schedule, "신촌", away.start * 60, campus.minute)
      : undefined;
  const times =
    today.schedule && !today.reason
      ? nextFrom(today.schedule, from.stops, today.minute, 4)
      : [];
  return (
    <section className="panel shuttle">
      <Head title="셔틀">
        {intercampus && (
          <a
            className="more"
            href={SHUTTLE_LINKS.reserve}
            target="_blank"
            rel="noreferrer"
          >
            좌석 예약 <ExternalLink size={13} />
          </a>
        )}
      </Head>
      {catchIt && away && (
        <p className="shuttle-tip">
          <Bus size={15} />
          <span>
            국제캠 <b>{away.name}</b> {hhmm(away.start)} 수업에는{" "}
            <b>{catchIt}</b> 신촌 출발 셔틀을 타세요.
          </span>
        </p>
      )}
      <div className="chips" role="group" aria-label="셔틀 노선">
        {SHUTTLE_FROM.map((f) => (
          <button
            key={f.key}
            aria-pressed={from.key === f.key}
            onClick={() => choose(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!today.schedule ? (
        <p className="muted">
          지금 적용되는 시간표가 아직 없어요.{" "}
          {intercampus
            ? "방학 시간표는 학교 공지에 올라와요."
            : "방학 중 운행은 학사 게시판 공지를 확인해 주세요."}
        </p>
      ) : today.reason === "weekend" || today.reason === "holiday" ? (
        <p className="muted">주말과 공휴일에는 셔틀이 다니지 않아요.</p>
      ) : (
        <>
          {times.length ? (
            <ul className="shuttle-times">
              {times.map((d, i) => (
                <li key={d.stop + d.time}>
                  <b>{d.time}</b>
                  <small>
                    {d.stop === "우정원" && "우정원 · "}
                    {i === 0
                        ? duration(toMinutes(d.time) - today.minute) + " 뒤"
                        : intercampus
                          ? "도착 약 " +
                            hhmmMin(toMinutes(d.time) + RIDE_MINUTES - 10)
                          : duration(toMinutes(d.time) - today.minute) + " 뒤"}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">오늘 남은 셔틀이 없어요.</p>
          )}
          <p className="muted small">
            {today.schedule.note && <>{today.schedule.note} </>}
            <a href={today.schedule.source} target="_blank" rel="noreferrer">
              {today.schedule.label} 시간표
            </a>{" "}
            · {(today.schedule.serviceUntil ?? today.schedule.until).slice(5).replace("-", ".")}까지 · 평일만
          </p>
        </>
      )}
      {latest && (
        <a
          className="shuttle-notice"
          href={latest.url}
          target="_blank"
          rel="noreferrer"
        >
          <Megaphone size={14} />
          <span>{latest.title}</span>
        </a>
      )}
    </section>
  );
}

const HALL_KEY = "makhakgi.hall";

function CampusMeals() {
  const today = seoulToday(useNow());
  const { menu, error } = useCampusMenu(today);
  const [hall, setHall] = useState("맛나샘");
  useEffect(() => setHall(localStorage.getItem(HALL_KEY) ?? "맛나샘"), []);
  if (error) return <p className="muted">{error}</p>;
  if (!menu)
    return (
      <div className="skeleton-lines" aria-label="불러오는 중">
        <div />
        <div />
      </div>
    );
  const halls = hallsOn(menu, today) ?? [];
  const shown = halls.find((h) => h.name === hall) ?? halls[0];
  if (!shown) return <p className="muted">오늘 올라온 교내 식당 메뉴가 없어요.</p>;
  return (
    <>
      <div className="chips" role="group" aria-label="교내 식당">
        {halls.map((h) => (
          <button
            key={h.campus + h.name}
            aria-pressed={h === shown}
            onClick={() => {
              setHall(h.name);
              localStorage.setItem(HALL_KEY, h.name);
            }}
          >
            {h.name}
            {h.campus !== "신촌" && " · " + h.campus}
          </button>
        ))}
      </div>
      {shown.corners.length ? (
        <dl className="meal-corners">
          {shown.corners.map((c, i) => (
            <div key={c.name + i}>
              <dt>{c.name}</dt>
              {c.items.map((m, j) => (
                <dd key={j}>
                  <span>{m.name}</span>
                  {m.price && <small>{m.price}</small>}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted">오늘은 올라온 메뉴가 없어요. 쉬는 날일 수 있어요.</p>
      )}
      {shown.hours && (
        <details className="meal-hours">
          <summary>운영시간</summary>
          <p>{shown.hours}</p>
        </details>
      )}
    </>
  );
}

function MealsPanel() {
  const { menu, error, loading } = useWeeklyMenu();
  return (
    <section className="panel meals">
      <Head title="학식">
        <a
          className="more"
          href={MENU_LINKS.campus}
          target="_blank"
          rel="noreferrer"
        >
          교내 식당 메뉴 <ExternalLink size={13} />
        </a>
      </Head>
      <CampusMeals />
      {menu ? (
        <>
          <a
            className="meal-post"
            href={menu.url}
            target="_blank"
            rel="noreferrer"
          >
            <UtensilsCrossed size={15} />
            <span>{menu.title}</span>
          </a>
          {menu.images.length ? (
            <div className="meal-images">
              {menu.images.slice(0, 2).map((src, i) => (
                <a key={src} href={src} target="_blank" rel="noreferrer">
                  <img src={src} alt={"식단표 이미지 " + (i + 1)} loading="lazy" />
                </a>
              ))}
            </div>
          ) : (
            <p className="muted">식단표 이미지를 찾지 못했어요. 글에서 확인해 주세요.</p>
          )}
        </>
      ) : loading ? (
        <div className="skeleton-lines" aria-label="불러오는 중">
          <div />
          <div />
        </div>
      ) : (
        <p className="muted">{error}</p>
      )}
      <div className="row meal-links">
        <a href={MENU_LINKS.coop} target="_blank" rel="noreferrer">
          생협 식단 안내 <ExternalLink size={13} />
        </a>
        <a href={MENU_LINKS.dorm} target="_blank" rel="noreferrer">
          생활관 식당 공지 <ExternalLink size={13} />
        </a>
      </div>
    </section>
  );
}

export function ServiceGrid({ compact = false }: { compact?: boolean }) {
  const groups = ["학사", "수업", "생활", "공지"] as const;
  if (compact)
    return (
      <div className="service-grid compact">
        {YONSEI_LINKS.slice(0, 8).map((l) => (
          <a key={l.label} href={l.url} target="_blank" rel="noreferrer">
            {l.label}
            <ExternalLink size={13} />
          </a>
        ))}
      </div>
    );
  return (
    <div className="stack">
      <ServiceFinder />
      <DesktopTools />
      {groups.map((g) => (
        <section className="panel" key={g}>
          <h2 className="service-head">{g}</h2>
          <div className="service-grid">
            {YONSEI_LINKS.filter((l) => l.group === g).map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noreferrer">
                <span>
                  <b>{l.label}</b>
                  <small>{l.hint}</small>
                </span>
                <ExternalLink size={15} />
              </a>
            ))}
          </div>
        </section>
      ))}
      <p className="muted small">
        학교 공식 사이트가 열립니다. 로그인은 학교 화면에서 직접 하세요.
      </p>
    </div>
  );
}

/** Home: today's classes, deadlines from school notices, links, and a short academic summary. */
export function Today({ data, go }: { data: Data; go: (i: number) => void }) {
  const { notices, loading, error, refresh } = useNotices();
  const now = seoulNow();
  const { tasks } = useLearnUs();
  const soon = deadlineItems(notices, tasks, 7).length;
  const name = data.profile.nickname?.trim();
  const total = useMemo(() => evaluate(data.profile, data.courses).find(r => r.id==="total" && r.verified), [data]);
  return (
    <div className="today">
      <div className="today-hero panel">
        <div>
          <p className="muted">
            {now.month}월 {now.date}일 {DAYS[now.weekday]}요일
          </p>
          <h2>
            {name ? name + "님, " : ""}
            {greeting(now.hour)}
          </h2>
        </div>
        <div className="row hero-stats">
          <button onClick={() => go(6)}>
            <CalendarClock size={18} />
            <span>
              <b>{loading && !notices.length ? "–" : soon}</b>
              <small>7일 안 마감</small>
            </span>
          </button>
          <button onClick={() => go(6)}>
            <Megaphone size={18} />
            <span>
              <b>
                {notices.filter(
                  (n) => n.published.slice(0, 10) === seoulToday(),
                ).length || "–"}
              </b>
              <small>오늘 새 공지</small>
            </span>
          </button>
        </div>
      </div>
      {total && total.required > 0 && <button className="credit-strip" onClick={() => go(1)}>
        <span>졸업 학점 <strong>{total.current}</strong> / {total.required}</span>
        <span className="meter"><span style={{width: Math.min(100,100*total.current/total.required)+"%"}}/></span>
        <b>{Math.max(0, +(total.required-total.current).toFixed(1))}학점 남음</b>
        <ArrowUpRight size={16}/>
      </button>}
      <div className="today-grid">
        <TodayClasses data={data} go={go} />
        <ShuttlePanel data={data} notices={notices} />
        <MealsPanel />
        <section className="panel">
          <Head title="다가오는 마감" action={() => go(6)} />
          {error && !notices.length ? (
            <NoticeError error={error} retry={() => refresh(true)} />
          ) : loading && !notices.length ? (
            <div className="skeleton-lines" aria-label="불러오는 중">
              <div />
              <div />
              <div />
            </div>
          ) : (
            <DeadlineList notices={notices} limit={6} days={30} />
          )}
        </section>
        <section className="panel">
          <Head title="새 공지" action={() => go(6)} />
          {notices.length ? (
            <ul className="notice-list">
              {notices.slice(0, 5).map((n) => (
                <NoticeRow key={n.id} n={n} />
              ))}
            </ul>
          ) : (
            !error && <p className="muted">불러오는 중…</p>
          )}
        </section>
        <section className="panel">
          <Head title="학교 서비스" action={() => go(8)} />
          <ServiceGrid compact />
        </section>
      </div>
      <section className="today-academic">
        <Head title="학업 요약" action={() => go(1)} />
        <div className="dashboard">
          <Overview data={data} go={go} />
        </div>
      </section>
    </div>
  );
}

export function Notices() {
  const { notices, loading, error, checked, refresh } = useNotices();
  const [topic, setTopic] = useState(""),
    [q, setQ] = useState("");
  // New and changed notices since the last time this page was read.
  const [seen, setSeen] = useState<Seen | null | undefined>(undefined);
  useEffect(() => setSeen(readSeen()), []);
  const diff = useMemo(
    () => (seen === undefined ? null : diffNotices(seen, notices)),
    [seen, notices],
  );
  const marks = useMemo(() => {
    const m = new Map<string, "새" | "수정">();
    if (diff && !diff.first) {
      diff.added.forEach((n) => m.set(n.id, "새"));
      diff.changed.forEach((n) => m.set(n.id, "수정"));
    }
    return m;
  }, [diff]);
  useEffect(() => {
    // First visit: remember the current list without marking everything new.
    if (diff?.first && notices.length) writeSeen(notices);
  }, [diff, notices]);
  const shown = notices.filter(
    (n) =>
      (!topic || n.topics.includes(topic)) &&
      (!q.trim() ||
        (n.title + n.publisher + n.excerpt)
          .toLowerCase()
          .includes(q.trim().toLowerCase())),
  );
  return (
    <div className="notices-page">
      <section className="panel">
        <Head title="다가오는 마감">
          <span className="muted small">
            공지 본문 앞부분에서 찾은 날짜예요. 원문에서 꼭 확인하세요.
          </span>
        </Head>
        {error && !notices.length ? (
          <NoticeError error={error} retry={() => refresh(true)} />
        ) : (
          <DeadlineList notices={notices} />
        )}
      </section>
      <section className="panel">
        <div className="split notices-tools">
          <h2>학교 공지</h2>
          <div className="row">
            {marks.size > 0 && (
              <button
                className="btn"
                onClick={() => {
                  writeSeen(notices);
                  setSeen(readSeen());
                }}
              >
                새 공지 {marks.size}개 모두 확인
              </button>
            )}
            {checked && (
              <span className="muted small">
                {new Date(checked).toLocaleTimeString("ko-KR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                확인
              </span>
            )}
            <button
              className="icon-btn"
              aria-label="새로고침"
              disabled={loading}
              onClick={() => refresh(true)}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>
        <div className="row wrap notice-filters">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label="공지 검색"
              placeholder="제목·부서 검색"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div className="chips">
            {["", ...TOPICS.map(([t]) => t)].map((t) => (
              <button
                key={t || "all"}
                aria-pressed={topic === t}
                onClick={() => setTopic(t)}
              >
                {t || "전체"}
              </button>
            ))}
          </div>
        </div>
        {shown.length ? (
          <ul className="notice-list">
            {shown.map((n) => (
              <NoticeRow key={n.id} n={n} />
            ))}
          </ul>
        ) : (
          <p className="muted">
            {loading ? "불러오는 중…" : "조건에 맞는 공지가 없어요."}
          </p>
        )}
        <a
          className="more-link"
          href={NOTICE_PAGE}
          target="_blank"
          rel="noreferrer"
        >
          연세대학교 공지사항 전체 보기 <ArrowUpRight size={14} />
        </a>
      </section>
    </div>
  );
}

type Row = MileageCourse;
const KEY = "makhakgi.mileage";
const blank = (name = ""): Row => ({
  id: uid(),
  name,
  importance: 3,
  required: false,
  hasAlternative: true,
});
const num = (v: string) =>
  v.trim() === "" ? undefined : Math.max(0, Math.floor(Number(v)) || 0);

export function Mileage({ data }: { data: Data }) {
  const [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(DEFAULT_TOTAL),
    [cap, setCap] = useState(DEFAULT_CAP),
    [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && Array.isArray(saved.rows)) {
        setRows(saved.rows);
        setTotal(saved.total ?? DEFAULT_TOTAL);
        setCap(saved.cap ?? DEFAULT_CAP);
      }
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ rows, total, cap }));
    } catch {}
  }, [rows, total, cap, ready]);
  const next = upcomingTerms(activePlan(data)).find((s) => s.courses.length);
  const importPlan = () => {
    if (!next) return;
    const have = new Set(rows.map((r) => r.name));
    setRows([
      ...rows,
      ...next.courses
        .filter((c) => !have.has(c.name))
        .map((c) => ({
          ...blank(c.name),
          required: c.category.includes("필수"),
        })),
    ]);
  };
  const plan = useMemo(
    () =>
      planMileage(
        rows.filter((r) => r.name.trim()),
        total,
        cap,
      ),
    [rows, total, cap],
  );
  const advice = new Map(plan.advice.map((a) => [a.id, a]));
  const edit = (id: string, patch: Partial<Row>) =>
    setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div className="mileage stack">
      <section className="panel">
        <div className="split wrap">
          <h2>마일리지 배분</h2>
          <div className="row wrap mileage-budget">
            <label>
              총 마일리지
              <input
                type="number"
                min={1}
                max={500}
                value={total}
                onChange={(e) => setTotal(num(e.target.value) ?? 0)}
              />
            </label>
            <label>
              과목당 최대
              <input
                type="number"
                min={1}
                max={total}
                value={cap}
                onChange={(e) => setCap(num(e.target.value) ?? 0)}
              />
            </label>
          </div>
        </div>
        <p className="muted small">
          정원·신청 인원·지난 커트라인을 넣을수록 정확해져요. 비워 둔 값은
          추정치로 계산하고 근거에 표시합니다. 결과는 계획용 참고값이며 성공을
          보장하지 않아요.
        </p>
        <div className="mileage-table" role="table" aria-label="마일리지 배분">
          {!!rows.length && (
            <div className="mileage-row head" role="row">
              <span>과목</span>
              <span>정원</span>
              <span>신청</span>
              <span>지난 커트</span>
              <span>중요도</span>
              <span>조건</span>
              <span>추천</span>
              <span />
            </div>
          )}
          {rows.map((r) => {
            const a = advice.get(r.id);
            return (
              <div className="mileage-row" role="row" key={r.id}>
                <input
                  aria-label="과목명"
                  placeholder="과목명"
                  value={r.name}
                  onChange={(e) => edit(r.id, { name: e.target.value })}
                />
                <input
                  aria-label="정원"
                  type="number"
                  min={0}
                  value={r.capacity ?? ""}
                  onChange={(e) =>
                    edit(r.id, { capacity: num(e.target.value) })
                  }
                />
                <input
                  aria-label="신청 인원"
                  type="number"
                  min={0}
                  value={r.applicants ?? ""}
                  onChange={(e) =>
                    edit(r.id, { applicants: num(e.target.value) })
                  }
                />
                <input
                  aria-label="지난 커트라인"
                  type="number"
                  min={0}
                  value={r.pastCutoff ?? ""}
                  onChange={(e) =>
                    edit(r.id, { pastCutoff: num(e.target.value) })
                  }
                />
                <select
                  aria-label="중요도"
                  value={r.importance}
                  onChange={(e) => edit(r.id, { importance: +e.target.value })}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {"★".repeat(n)}
                    </option>
                  ))}
                </select>
                <span className="mileage-flags">
                  <label>
                    <input
                      type="checkbox"
                      checked={r.required}
                      onChange={(e) =>
                        edit(r.id, { required: e.target.checked })
                      }
                    />
                    졸업 필수
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={!r.hasAlternative}
                      onChange={(e) =>
                        edit(r.id, { hasAlternative: !e.target.checked })
                      }
                    />
                    대체 불가
                  </label>
                </span>
                <span className="mileage-result">
                  {a ? (
                    <>
                      <b>{a.bid}</b>
                      <small className={"risk " + a.risk}>
                        {a.risk} {Math.round(a.chance * 100)}%
                      </small>
                      <small className="muted" title="예상 커트라인의 근거">
                        커트 ≈{a.cutoff} · {a.basis}
                      </small>
                    </>
                  ) : (
                    "–"
                  )}
                </span>
                <button
                  className="icon-btn"
                  aria-label="과목 삭제"
                  onClick={() => setRows(rows.filter((x) => x.id !== r.id))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="row wrap mileage-actions">
          <button className="btn" onClick={() => setRows([...rows, blank()])}>
            <Plus size={15} /> 과목 추가
          </button>
          {next && (
            <button className="btn" onClick={importPlan}>
              <Clock size={15} /> {next.year}년 {next.term} 계획에서 불러오기
            </button>
          )}
          {!!rows.length && (
            <span className="muted mileage-sum">
              {plan.spent} / {plan.total} 사용
              {plan.total - plan.spent > 0 &&
                " · " + (plan.total - plan.spent) + " 남음"}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
