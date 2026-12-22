// A private iCalendar (.ics) feed of the week's classes and notice deadlines,
// for Google Calendar or the iPhone Calendar app to subscribe to.
import { termRange, weekClasses, type ClassBlock } from "./today";
import { seoulToday, upcoming, type Notice } from "./notices";
import type { Data } from "./types";

export { termRange };

const pad = (n: number) => String(n).padStart(2, "0");
const compact = (date: string) => date.replace(/-/g, "");
const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
/** 0 = 월 … 6 = 일, for a YYYY-MM-DD date. */
const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7;

/** Escapes text for an iCalendar value (RFC 5545 §3.3.11). */
export function icsText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

/** Folds a content line at 75 octets, never inside a UTF-8 character. */
export function fold(line: string) {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "",
    size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export type CalendarEvent = {
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
} & (
  | { allDay: string } // YYYY-MM-DD
  | { start: string; end: string; until?: string } // YYYYMMDDTHHMMSS, Seoul time
);

/**
 * One weekly event per class block. Classes run from the first meeting day
 * on or after the semester start until the semester ends. Periods are 50
 * minutes, so a block of 1–2교시 runs 09:00–10:50.
 */
export function classEvents(
  blocks: ClassBlock[],
  range: { start: string; end: string },
): CalendarEvent[] {
  return blocks.map((b) => {
    const first = addDays(range.start, (b.day - weekday(range.start) + 7) % 7);
    return {
      uid: `class-${b.code}-${b.day}-${b.start}-${compact(range.start)}@makhakgi`,
      summary: b.name,
      location: b.campus + "캠퍼스",
      description: b.code,
      start: `${compact(first)}T${pad(b.start)}0000`,
      end: `${compact(first)}T${pad(b.end - 1)}5000`,
      until: compact(range.end),
    };
  });
}

/** All-day events for notice deadlines in the next `days` days. */
export function deadlineEvents(
  notices: Notice[],
  today = seoulToday(),
  days = 120,
): CalendarEvent[] {
  return upcoming(notices, today, days).map((x) => ({
    uid: `deadline-${x.notice.id}-${compact(x.date)}@makhakgi`,
    summary: "마감 · " + x.notice.title,
    description: [x.notice.publisher, x.context, x.notice.url]
      .filter(Boolean)
      .join("\n"),
    url: x.notice.url,
    allDay: x.date,
  }));
}

/** The week's classes as events, or none when no semester has meeting times. */
export function timetableEvents(d: Data, now = new Date()) {
  const week = weekClasses(d, now);
  const m = week.label.match(/^(\d{4})년 ([12]학기)/);
  if (!m || !week.blocks.length) return [];
  return classEvents(week.blocks, termRange(Number(m[1]), m[2]));
}

const stamp = (now: Date) =>
  now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** A full VCALENDAR document with CRLF line endings. */
export function buildCalendar(
  events: CalendarEvent[],
  now = new Date(),
  name = "막학기 시간표·마감",
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//makhakgi//calendar//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + icsText(name),
    "X-WR-TIMEZONE:Asia/Seoul",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Seoul",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0900",
    "TZOFFSETTO:+0900",
    "TZNAME:KST",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", "UID:" + e.uid, "DTSTAMP:" + stamp(now));
    if ("allDay" in e) {
      lines.push(
        "DTSTART;VALUE=DATE:" + compact(e.allDay),
        "DTEND;VALUE=DATE:" + compact(addDays(e.allDay, 1)),
        "TRANSP:TRANSPARENT",
      );
    } else {
      lines.push(
        "DTSTART;TZID=Asia/Seoul:" + e.start,
        "DTEND;TZID=Asia/Seoul:" + e.end,
      );
      // UNTIL in UTC: the end of the last day in Seoul.
      if (e.until) lines.push(`RRULE:FREQ=WEEKLY;UNTIL=${e.until}T145959Z`);
    }
    lines.push("SUMMARY:" + icsText(e.summary));
    if (e.location) lines.push("LOCATION:" + icsText(e.location));
    if (e.description) lines.push("DESCRIPTION:" + icsText(e.description));
    if (e.url) lines.push("URL:" + e.url);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
