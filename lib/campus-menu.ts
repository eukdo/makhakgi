/** 교내 식당 주간식단. The school's menu page carries the whole week as JSON. */
import { mondayOf } from "./briefing";
import { daysUntil } from "./notices";

export const CAMPUS_MENU_URL = "https://www.yonsei.ac.kr/_custom/yonsei/m/menu.jsp";

export type MenuItem = { name: string; price?: string };
export type Corner = { name: string; items: MenuItem[] };
export type Hall = { campus: string; name: string; hours: string; corners: Corner[] };
export type CampusMenu = {
  /** Monday of the week shown, YYYY-MM-DD (Korea). */
  week: string;
  /** 월…일 */
  days: Hall[][];
};

const text = (value: unknown) =>
  String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();

/** Menu names repeat in English after the Korean one; keep the Korean part. */
const korean = (name: string) =>
  name.replace(/^(.*?[가-힣][^A-Za-z]*?)\s+\(?[A-Z][a-z].*$/s, "$1").trim();

/** "5800" and "6,500원" → "6,500원"; a cell may hold several prices. */
export function menuPrice(raw: unknown) {
  return text(raw)
    .split(/\s+/)
    .map((p) => Number(p.replace(/[.,]/g, "").match(/\d+/)?.[0] ?? 0))
    .filter((n) => n > 0)
    .map((n) => n.toLocaleString("ko-KR") + "원")
    .join(" · ");
}

// Side dishes of the set meal: the school's own page hides their price too.
const SIDES = ["조식자율바", "공통메뉴", "샐러드바"];

type RawHall = {
  name?: string;
  time?: string;
  type?: { name?: string; item?: { name?: string; price?: string }[] }[];
};
type RawDay = { campusName?: string; cls?: string; refectory?: RawHall[] }[];

/** Reads `var weekData = [...]` as data only; nothing in the page is run. */
export function parseCampusMenu(html: string, today: string): CampusMenu {
  const line = html.match(/var\s+weekData\s*=\s*(\[.*\])\s*;?[ \t]*\r?$/m)?.[1];
  if (!line) throw Error("Menu format changed");
  const raw = JSON.parse(line) as RawDay[];
  if (!Array.isArray(raw) || raw.length !== 7) throw Error("Menu format changed");
  const days = raw.map((day) =>
    (day ?? [])
      .filter((c) => c.cls !== "wj") // 미래캠퍼스(원주)
      .flatMap((c) =>
        (c.refectory ?? []).map((r): Hall => {
          const name = text(r.name);
          return {
            campus: text(c.campusName),
            name,
            hours: text(r.time),
            corners: (r.type ?? [])
              .map((t): Corner => {
                const corner = text(t.name);
                const side = name === "맛나샘" && SIDES.includes(corner);
                return {
                  name: corner,
                  items: (t.item ?? [])
                    .map((i) => ({
                      name: korean(text(i.name)),
                      price: (!side && menuPrice(i.price)) || undefined,
                    }))
                    .filter((i) => i.name),
                };
              })
              .filter((t) => t.items.length),
          };
        }),
      ),
  );
  if (!days.some((d) => d.length)) throw Error("Empty menu");
  return { week: mondayOf(today), days };
}

/** Today's halls, or null when the saved week is not this week. */
export function hallsOn(menu: CampusMenu, today: string): Hall[] | null {
  return menu.days[daysUntil(today, menu.week)] ?? null;
}
