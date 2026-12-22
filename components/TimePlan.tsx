"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { springTerm } from "@/lib/spring-2027";
import Papa from "papaparse";
import {
  asSections,
  clock,
  collisionWarnings,
  handbook,
  scheduleFor,
  weekStats,
  weekdays,
  type Meeting,
  type SectionRow,
  type TimetableOptions,
} from "@/lib/timetable";
import {
  parseSectionTable,
  periods,
  workbookRows,
} from "@/lib/section-rows.mjs";
import type { Course, Semester } from "@/lib/types";
import type { Options } from "@/lib/recommender";

export function useNoticeFeed() {
  const [feed, set] = useState<{ rows: SectionRow[]; label: string }>({
    rows: [],
    label: "학부대학 교양 공지 확인 중…",
  });
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/yonsei", { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        const rows = asSections(
          data.groups.flatMap((g: { rows: unknown[] }) => g.rows),
        ).filter(row => row[0] >= springTerm);
        if (!rows.length) return set({rows, label: "최근 교양 공지 없음"});
        set({
          rows,
          label:
            "교양 공지 " +
            data.groups.length +
            "건 확인 · " +
            new Date(data.checked).toLocaleDateString("ko-KR"),
        });
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          set({ rows: [], label: "교양 공지 연결 실패 · 저장된 자료 사용" });
      });
    return () => ctrl.abort();
  }, []);
  return feed;
}
export function TimePlan({
  config,
  feed,
  onChange,
}: {
  config: Options;
  feed: ReturnType<typeof useNoticeFeed>;
  onChange: (v: TimetableOptions) => void;
}) {
  const t = config.timetable!;
  const change = (patch: Partial<TimetableOptions>) =>
    onChange({ ...t, ...patch });
  const [raw, text] = useState("");
  const [error, fail] = useState("");
  const [reading, setReading] = useState(false);
  const [term, setTerm] = useState(config.start.year + "-" + config.start.term);
  const terms = Array.from({ length: config.count }, (_, i) => {
    const index = i + Number(config.start.term === "2학기");
    const year = config.start.year + Math.floor(index / 2),
      name = index % 2 ? "2학기" : "1학기";
    const schedule = scheduleFor(year, name, {
      ...t,
      notices: feed.rows,
      unavailable: "",
    });
    return { label: year + "-" + name, schedule };
  });
  const fallback = terms.some((m) => m.label === term) ? term : terms[0].label;
  async function read(files?: File[]) {
    fail("");
    setReading(true);
    try {
      const items: unknown[] = [];
      const parse = (value: string) =>
        parseSectionTable(
          Papa.parse<string[]>(value, {
            skipEmptyLines: "greedy",
            delimiter: value.includes("\t") ? "\t" : ",",
          }).data,
          fallback,
        );
      if (!files) items.push(...parse(raw));
      else
        for (const file of files) {
          if (file.size > 8 * 1024 * 1024)
            throw Error("파일당 8MB 이하로 선택하세요.");
          if (/\.xlsx$/i.test(file.name)) {
            const { Workbook } = await import("exceljs");
            items.push(
              ...(await workbookRows(
                Workbook,
                await file.arrayBuffer(),
                fallback,
              )),
            );
          } else items.push(...parse(await file.text()));
        }
      const rows = asSections(items).filter(row => row[0] >= springTerm);
      if (!rows.length)
        throw Error(
          "2027-1학기 이후의 분반이 없습니다. 학기, 학정번호-분반-실습, 학점, 캠퍼스, 강의시간을 확인하세요.",
        );
      const merged = new Map(
        [...(t.imported ?? []), ...rows].map((row) => [row[0] + row[1], row]),
      );
      change({ imported: [...merged.values()] });
      text("");
    } catch (e) {
      fail(e instanceof Error ? e.message : "파일 형식을 확인하세요.");
    } finally {
      setReading(false);
    }
  }
  return (
    <fieldset className="schedule-input">
      <legend>수강편람과 시간표</legend>
      <label>
        시간표 적용 방식
        <select
          value={t.mode}
          onChange={(e) =>
            change({ mode: e.target.value as TimetableOptions["mode"] })
          }
        >
          <option value="practice">
            개설 예정 포함 · 이후 1학기는 모의 설계
          </option>
          <option value="only">공지·가져온 분반이 있는 학기만 설계</option>
          <option value="auto">자료 없는 학기는 시간표 없이 과목만 추천</option>
        </select>
      </label>
      <div className="schedule-sources" aria-live="polite">
        {terms.map(({ label, schedule }) => (
          <small key={label} className={schedule ? "" : "warning"}>
            {label} ·{" "}
            {!schedule
              ? "분반 자료 없음"
              : (schedule.simulation
                  ? schedule.sourceTerm + " 기준 모의 시간표"
                  : schedule.provisional ? "개설 예정" : "편람 반영") +
                " · " +
                schedule.count.toLocaleString() +
                "분반"}
          </small>
        ))}
      </div>
      {terms.some((x) => x.schedule?.simulation) && (
        <small className="muted">
          이후 1학기는 2027-1학기 개설 예정 분반으로 겹침을 검사합니다. 실제
          시간과 다를 수 있습니다.
        </small>
      )}
      {t.mode !== "only" && terms.some((x) => !x.schedule) && (
        <small className="warning">
          예상 계획은 시간 검사를 하지 않습니다. 해당 학기 편람을 가져오세요.
        </small>
      )}
      <small className="muted">
        {feed.label} · 2027-1학기 GROW·공간대관 기준입니다. 누락된 학점은 학정번호와 과목명이 일치하는 요람에서 보충합니다. 학점 미확인·출처 불일치·분 단위 대관은 직접 선택하세요.
      </small>
      <div className="ai-grid">
        <label>
          캠퍼스
          <select
            value={t.campus ?? ""}
            onChange={(e) => change({ campus: e.target.value })}
          >
            <option value="auto">자동 · 1학년은 국제 우선</option>
            <option value="">신촌 + 국제</option>
            <option>신촌</option>
            <option>국제</option>
          </select>
        </label>
        <label>
          피할 시간 (교시)
          <input
            placeholder="월1,2/금5"
            value={t.unavailable ?? ""}
            maxLength={140}
            onChange={(e) => change({ unavailable: e.target.value })}
          />
        </label>
        <label>
          수업 시작
          <select
            value={t.startAfter ?? ""}
            onChange={(e) =>
              change({
                startAfter: e.target.value ? +e.target.value : undefined,
              })
            }
          >
            <option value="">제한 없음</option>
            <option value="2">10시부터 · 1교시 빼기</option>
            <option value="3">11시부터</option>
            <option value="5">13시부터 · 오후만</option>
          </select>
        </label>
        <label>
          수업 종료
          <select
            value={t.endBefore ?? ""}
            onChange={(e) =>
              change({
                endBefore: e.target.value ? +e.target.value : undefined,
              })
            }
          >
            <option value="">제한 없음</option>
            <option value="9">18시 전 · 야간 빼기</option>
            <option value="8">17시 전</option>
            <option value="7">16시 전</option>
          </select>
        </label>
      </div>
      <div className="schedule-days" role="group" aria-label="공강 요일">
        <span>공강 요일</span>
        {Array.from(weekdays.slice(0, 5)).map((day) => {
          const on = !!t.freeDays?.includes(day);
          return (
            <button
              key={day}
              type="button"
              className="btn"
              aria-pressed={on}
              aria-label={day + "요일 공강"}
              disabled={!on && (t.freeDays?.length ?? 0) >= 2}
              onClick={() =>
                change({
                  freeDays: on
                    ? t.freeDays!.filter((x) => x !== day)
                    : [...(t.freeDays ?? []), day],
                })
              }
            >
              {day}
            </button>
          );
        })}
      </div>
      <label>
        시간표 스타일
        <select
          value={t.style ?? "balanced"}
          onChange={(e) =>
            change({ style: e.target.value as TimetableOptions["style"] })
          }
        >
          <option value="balanced">
            균형 · 하루 6시간 이하, 점심시간 비우기
          </option>
          <option value="compact">몰아 듣기 · 등교일과 빈 시간 줄이기</option>
        </select>
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={!!t.weekend}
          onChange={(e) => change({ weekend: e.target.checked })}
        />
        주말 수업도 넣기
      </label>
      <small className="muted">
        겹치는 분반과 같은 날 신촌·국제를 오가는 조합은 만들지 않습니다. 공강
        요일과 시작·종료 시각은 꼭 지키고, 스타일은 가능한 조합 가운데 고르는
        기준입니다.
      </small>
      <details>
        <summary>
          최신 편람 가져오기{" "}
          {t.imported?.length ? "· " + t.imported.length + "분반" : ""}
        </summary>
        <div className="stack">
          <small>
            <a href={handbook} target="_blank" rel="noreferrer">
              연세포탈 수강편람 ↗
            </a>{" "}
            또는{" "}
            <a
              href="https://universitycollege.yonsei.ac.kr/uc/notice/student-notice.do?mode=list&srSearchKey=article_title&srSearchVal=개설%20교양교과목"
              target="_blank"
              rel="noreferrer"
            >
              학부대학 공지 ↗
            </a>
            에서 받은 표를 쓰세요. 같은 과목의 기존 분반은 교체됩니다.
          </small>
          <label>
            학기 표시가 없는 파일의 적용 학기
            <select value={fallback} onChange={(e) => setTerm(e.target.value)}>
              {terms.map((m) => (
                <option key={m.label}>{m.label}</option>
              ))}
            </select>
          </label>
          <input
            type="file"
            multiple
            aria-label="수강편람 파일"
            accept=".csv,.tsv,.xlsx"
            disabled={reading}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) void read(files);
            }}
          />
          <label>
            표 붙여넣기
            <textarea
              rows={3}
              value={raw}
              maxLength={1000000}
              onChange={(e) => text(e.target.value)}
              placeholder={"학기\t학정번호-분반-실습\t학점\t캠퍼스\t강의시간"}
            />
          </label>
          <small className="muted">
            다섯 칸을 탭으로 구분하세요. 예시
            <br />
            2027-1학기　BIZ1101-01-00　3　신촌　월7,8,수8
          </small>
          <button
            type="button"
            className="btn"
            disabled={reading || !raw.trim()}
            onClick={() => read()}
          >
            붙여넣은 분반 반영
          </button>
          {error && (
            <small role="alert" className="warning">
              {error}
            </small>
          )}
          {t.imported?.length ? (
            <>
              <small>
                {[...new Set(t.imported.map((r) => r[0]))].join(", ")} ·{" "}
                {t.imported.length}분반을 읽었습니다.
              </small>
              <button
                type="button"
                className="btn"
                onClick={() => change({ imported: [] })}
              >
                가져온 분반 제외
              </button>
            </>
          ) : null}
          <small className="muted">
            파일은 브라우저에서만 읽고, 계획에는 선택한 분반과 시간만
            저장합니다.
          </small>
        </div>
      </details>
    </fieldset>
  );
}
const hues = [
  "var(--accent)",
  "var(--success)",
  "var(--violet)",
  "var(--warning)",
  "var(--danger)",
  "#0e8aa8",
  "#b3488f",
  "#6f7d12",
];
type Block = {
  course: Course;
  hue: string;
  day: number;
  start: number;
  end: number;
};
// Consecutive periods of one course on one day become a single block.
function blocks(courses: Course[]) {
  const list: Block[] = [];
  courses.forEach((course, index) => {
    if (!course.meeting) return;
    const byDay = new Map<number, number[]>();
    for (const n of periods(course.meeting.time) as number[]) {
      const day = Math.floor(n / 32);
      byDay.set(day, [...(byDay.get(day) ?? []), (n % 32) - 1]);
    }
    for (const [day, hours] of byDay) {
      hours.sort((a, b) => a - b);
      let start = hours[0];
      hours.forEach((h, i) => {
        if (i === hours.length - 1 || hours[i + 1] !== h + 1) {
          list.push({ course, hue: hues[index % hues.length], day, start, end: h });
          start = hours[i + 1];
        }
      });
    }
  });
  return list;
}
export function WeekGrid({ courses }: { courses: Course[] }) {
  const list = blocks(courses);
  if (!list.length) return null;
  const days = Array.from({ length: 7 }, (_, i) => i).filter(
    (d) => d < 5 || list.some((b) => b.day === d),
  );
  const from = Math.min(1, ...list.map((b) => b.start));
  const to = Math.max(9, ...list.map((b) => b.end));
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const mixed = new Set(list.map((b) => b.course.meeting!.campus)).size > 1;
  return (
    <div
      className="week-grid"
      style={{
        gridTemplateColumns: `2.4em repeat(${days.length}, minmax(0, 1fr))`,
        gridTemplateRows: `auto repeat(${hours.length}, var(--week-row))`,
      }}
      role="img"
      aria-label={
        "주간 시간표 · " +
        list
          .map(
            (b) =>
              weekdays[b.day] +
              " " +
              clock(b.start) +
              " " +
              b.course.name,
          )
          .join(", ")
      }
    >
      <span />
      {days.map((d, i) => (
        <span
          key={d}
          className="week-day"
          style={{ gridColumn: i + 2, gridRow: 1 }}
        >
          {weekdays[d]}
        </span>
      ))}
      {hours.map((h, r) => (
        <span
          key={h}
          className="week-hour"
          style={{ gridColumn: 1, gridRow: r + 2 }}
        >
          {h + 8}
        </span>
      ))}
      {hours.flatMap((h, r) =>
        days.map((d, i) => (
          <span
            key={d + "-" + h}
            className="week-cell"
            style={{ gridColumn: i + 2, gridRow: r + 2 }}
          />
        )),
      )}
      {list.map((b) => (
        <span
          key={b.course.id + b.day + "-" + b.start}
          className={"week-block" + (b.end === b.start ? " short" : "")}
          title={
            b.course.name +
            " · " +
            b.course.meeting!.section +
            " · " +
            b.course.meeting!.time +
            " · " +
            b.course.meeting!.campus
          }
          style={
            {
              "--hue": b.hue,
              gridColumn: days.indexOf(b.day) + 2,
              gridRow: `${b.start - from + 2} / span ${b.end - b.start + 1}`,
            } as CSSProperties
          }
        >
          <b>{b.course.name}</b>
          {b.end > b.start && (
            <small>
              {b.course.meeting!.time.includes(":") ? b.course.meeting!.time.split("/").find(t => t.startsWith(weekdays[b.day]))?.split("~")[0].slice(1) : mixed ? b.course.meeting!.campus : clock(b.start)}
            </small>
          )}
        </span>
      ))}
    </div>
  );
}
export function weekSummary(meetings: Pick<Meeting, "time" | "campus">[]) {
  const w = weekStats(meetings);
  if (!w.days.length) return "";
  return [
    "주 " + w.days.length + "일 등교",
    w.freeDays.length ? w.freeDays.join("·") + " 공강" : null,
    "주 " + w.hours + "시간",
    clock(w.first!) + "–" + clock(w.last! + 1),
    w.gaps ? "빈 시간 " + w.gaps + "시간" : "빈 시간 없음",
    w.campuses.length > 1 ? "신촌·국제 요일 분리" : w.campuses[0],
  ]
    .filter(Boolean)
    .join(" · ");
}
export function Week({ s }: { s: Semester }) {
  const slots = s.courses.map(
    (c) => periods(c.meeting?.time ?? "") as number[],
  );
  const missing = slots.filter((list) => !list.length).length;
  if (!s.courses.length) return null;
  if (missing === s.courses.length)
    return (
      <small className="warning">
        분반 미배정 · 시간 겹침을 검사하지 않았습니다.
      </small>
    );
  const sources = new Set(
    s.courses.flatMap((c) => (c.meeting ? [c.meeting.sourceTerm] : [])),
  );
  const [term] = sources;
  const source =
    sources.size > 1
      ? "서로 다른 학기 자료가 포함된 모의 시간표"
      : term === s.year + "-" + s.term
        ? s.courses.some(c => c.meeting?.source === "개설 예정") ? "해당 학기 개설 예정 분반" : "해당 학기 실제 분반"
        : term + " 기준 모의 시간표";
  const status = collisionWarnings(s.courses).length
    ? "시간 겹침 있음"
    : missing
      ? "배정된 과목끼리 겹침 없음"
      : "시간 겹침 없음";
  const meetings = s.courses.flatMap((c) => (c.meeting ? [c.meeting] : []));
  return (
    <div className="schedule-week">
      <b>
        {source} · {status}
      </b>
      <small className="block muted">{weekSummary(meetings)}</small>
      {missing > 0 && (
        <small className="block warning">
          {missing}과목은 분반이 없어 검사에서 제외했습니다.
        </small>
      )}
      <WeekGrid courses={s.courses} />
    </div>
  );
}
