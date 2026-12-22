// Yonsei public notice feed (www.yonsei.ac.kr 공지사항 RSS) and the dates
// found in each notice. Ideas adapted from the MIT-licensed yonsei-skills
// notice monitor; this is a smaller, dependency-free version.

export type DateMention = {
  /** YYYY-MM-DD */
  date: string;
  /** 마감: a deadline or the end of an application period. 일정: an event day. */
  kind: "마감" | "일정";
  /** Short text around the date, for the reader to judge it. */
  context: string;
};
export type Notice = {
  id: string;
  title: string;
  url: string;
  /** YYYY-MM-DD HH:mm, Korea time as the board publishes it. */
  published: string;
  publisher: string;
  excerpt: string;
  topics: string[];
  dates: DateMention[];
  /** Where it came from; absent = the university-wide 공지 RSS. */
  board?: import("./boards").BoardId;
};

export const NOTICE_ORIGIN = "https://www.yonsei.ac.kr";
export const NOTICE_RSS = NOTICE_ORIGIN + "/bbs/sc/58/rssList.do?row=50";
export const NOTICE_PAGE = NOTICE_ORIGIN + "/sc/254/subview.do";

export const TOPICS: [string, RegExp][] = [
  ["장학", /장학|학자금|근로/],
  ["등록·학적", /등록금|등록|휴학|복학|학적|자퇴|재입학/],
  ["수강", /수강|강의|교과목|계절학기|학점교류|성적/],
  ["졸업", /졸업|학위|논문|전공|부전공|복수전공|연계전공/],
  ["생활", /생활관|기숙사|셔틀|식당|입사|퇴사/],
  ["교환·유학", /교환학생|파견|어학|유학|해외/],
  [
    "IT·시스템",
    /로그인|포털|메일|홈페이지|인증|와이파이|시스템 점검|서비스.*중지/,
  ],
  ["취업·창업", /취업|채용|인턴|창업|공모전|대회|설명회|특강/],
];

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decode(text: string): string {
  // The board double-encodes some entities (&amp;#9312;), so decode twice.
  let out = text;
  for (let i = 0; i < 2; i++)
    out = out.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, name: string) => {
      if (name[0] === "#") {
        const code =
          name[1] === "x" || name[1] === "X"
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : all;
      }
      return ENTITIES[name.toLowerCase()] ?? all;
    });
  return out;
}
const clean = (text: string) =>
  decode(text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function field(item: string, tag: string) {
  const m = item.match(
    new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)</" + tag + ">", "i"),
  );
  return m ? clean(m[1]) : "";
}

/** Notices in the order the board lists them (newest first). */
export function parseNoticeRss(xml: string): Omit<Notice, "dates">[] {
  const out: Omit<Notice, "dates">[] = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    // Titles on this board end with a stray "}".
    const title = field(item, "title").replace(/\s*\}$/, "");
    const link = field(item, "link");
    if (!title || !link) continue;
    let url: URL;
    try {
      url = new URL(link, NOTICE_ORIGIN);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.hostname !== "www.yonsei.ac.kr")
      continue;
    url.search = "";
    const published = field(item, "pubDate").replace(/:\d\d(\.\d+)?$/, "");
    const publisher = field(item, "author") || "연세대학교";
    const excerpt = field(item, "description").slice(0, 600);
    const id = url.pathname.match(/\/(\d+)\/artclView/)?.[1] ?? url.pathname;
    const topics = TOPICS.filter(([, re]) => re.test(title)).map(([t]) => t);
    if (/장학/.test(publisher) && !topics.length) topics.push("장학");
    out.push({
      id,
      title,
      url: url.toString(),
      published,
      publisher,
      excerpt,
      topics,
    });
  }
  return out;
}

const DEADLINE =
  /마감|까지|기한|신청\s*기간|접수\s*기간|납부\s*기간|등록\s*기간|모집\s*기간|공모\s*기간|지원\s*기간|제출/;
// Words that make a period an application window rather than an event.
const APPLY = /신청|접수|모집|지원|제출|납부|등록|변경/;
// A labelled period that is not an application window ("활동기간: A ~ B"), and
// 성적 정정, which is one even without the usual words. Both must sit right
// before the range they name.
const NOT_APPLY =
  /(활동|근로|근무|교육|연수|운영|운행|파견|계약|수업|이용|인턴)\s*(기간|일정)\s*[\])]?\s*[:：]?\s*$/;
const CORRECTION = /(정정|이의\s*신청)\s*(기간)?\s*[:：]?\s*$/;
const EVENT = /일시|일정|행사|개최|시행|점검|시험|설명회|특강|발표/;
const DATE =
  /(?<![\d.])(?:(20\d\d)\s*(?:[./-]|년)\s*)?(\d{1,2})\s*(?:[./]|월)\s*(\d{1,2})\s*(?:일|\.)?(?:\s*\([월화수목금토일]\))?/g;

// Between the two ends of a range: an optional start time, then ~ or 부터.
const RANGE = /^\s*(?:\d{1,2}:\d\d\s*)?(?:[~∼～–-]|부터)\s*$/;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) =>
  y + "-" + pad(m) + "-" + pad(d);
function valid(y: number, m: number, d: number) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * Dates in a notice's text. A date without a year takes the year the notice
 * was published, or the next year when that would put it well before the
 * notice. The end of a range ("12.1.~12.5.") counts as a deadline.
 */
export function extractDates(text: string, published: string): DateMention[] {
  const base = /^(20\d\d)-(\d\d)-(\d\d)/.exec(published);
  if (!base) return [];
  const pubYear = +base[1];
  const pubDay = Date.UTC(pubYear, +base[2] - 1, +base[3]);
  const found = new Map<string, DateMention>();
  const matches = [...text.matchAll(DATE)];
  matches.forEach((m, i) => {
    const raw = m[0];
    const at = m.index!;
    // "3.5" alone is too often a number (평점 3.5, 2.5억); require 월/일 or a
    // trailing dot or a year for dotted dates.
    const dotted = !/[월년]/.test(raw);
    const lead = text.slice(Math.max(0, at - 3), at);
    const tildeLead = /[~∼～]\s*$/.test(lead);
    if (dotted && !m[1] && !tildeLead && !/(\.|\))$/.test(raw.trimEnd()))
      return;
    const month = +m[2],
      day = +m[3];
    let year = m[1] ? +m[1] : pubYear;
    if (!valid(year, month, day)) return;
    if (!m[1] && Date.UTC(year, month - 1, day) < pubDay - 60 * 86400000)
      year += 1;
    const before = text.slice(Math.max(0, at - 40), at);
    const after = text.slice(at + raw.length, at + raw.length + 30);
    const next = matches[i + 1];
    const prev = matches[i - 1];
    const startsRange =
      next && RANGE.test(text.slice(at + raw.length, next.index));
    const endsRange =
      prev && RANGE.test(text.slice(prev.index! + prev[0].length, at));
    if (startsRange) return; // the range's end carries it
    // For a range, read the words before where it starts ("신청 기간: A ~ B").
    const window =
      (endsRange && prev
        ? text.slice(Math.max(0, prev.index! - 40), at)
        : before) +
      raw +
      after;
    // "(~1/18)" in a title: an open-ended period that ends that day.
    const tilde = !endsRange && tildeLead;
    const label =
      endsRange && prev
        ? text.slice(Math.max(0, prev.index! - 40), prev.index!)
        : "";
    const kind: DateMention["kind"] | null = NOT_APPLY.test(label)
      ? "일정"
      : tilde || CORRECTION.test(label) || DEADLINE.test(window) || (endsRange && APPLY.test(window))
        ? "마감"
        : endsRange || EVENT.test(window)
          ? "일정"
          : null;
    if (!kind) return;
    const date = iso(year, month, day);
    const context = (
      endsRange && prev
        ? text.slice(Math.max(0, prev.index! - 30), at + raw.length)
        : window
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 90);
    const key = date + kind;
    if (!found.has(key)) found.set(key, { date, kind, context });
  });
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function withDates(n: Omit<Notice, "dates">): Notice {
  return { ...n, dates: extractDates(n.title + " " + n.excerpt, n.published) };
}

/** Today in Korea, YYYY-MM-DD. */
export function seoulToday(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

/** Days from today (Korea) to a YYYY-MM-DD date. */
export function daysUntil(date: string, today = seoulToday()) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
}

/**
 * A notice's deadline still ahead: the latest one, since earlier dates in an
 * excerpt are usually eligibility windows or the start of the period.
 */
export function nextDeadline(n: Notice, today = seoulToday()) {
  const ahead = n.dates.filter(
    (d) => d.kind === "마감" && daysUntil(d.date, today) >= 0,
  );
  const d = ahead.at(-1);
  return d && { ...d, left: daysUntil(d.date, today) };
}

/** Upcoming deadlines across notices (one per notice), soonest first. */
export function upcoming(notices: Notice[], today = seoulToday(), days = 45) {
  return notices
    .flatMap((n) => {
      const d = nextDeadline(n, today);
      return d ? [{ notice: n, ...d }] : [];
    })
    .filter((x) => x.left <= days)
    .sort(
      (a, b) => a.left - b.left || a.notice.title.localeCompare(b.notice.title),
    );
}
