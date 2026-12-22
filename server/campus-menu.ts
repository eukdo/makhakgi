import { CAMPUS_MENU_URL, parseCampusMenu, type CampusMenu } from "@/lib/campus-menu";
import { mondayOf } from "@/lib/briefing";
import { seoulToday } from "@/lib/notices";

let until = 0,
  cached: CampusMenu | undefined,
  pending: Promise<CampusMenu> | null = null;

async function load() {
  // The menu page answers with a redirect to its list page on the same site.
  const response = await fetch(CAMPUS_MENU_URL, {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: "text/html" },
  });
  if (!response.ok || new URL(response.url).hostname !== "www.yonsei.ac.kr")
    throw Error("Menu unavailable");
  const html = await response.text();
  if (html.length > 2_000_000) throw Error("Page too large");
  cached = parseCampusMenu(html, seoulToday());
  until = Date.now() + 60 * 60000;
  return cached;
}

/** This week's cafeteria menus, cached for an hour per instance. */
export async function campusMenu() {
  if (cached && until > Date.now() && cached.week === mondayOf(seoulToday()))
    return cached;
  pending ??= load().finally(() => (pending = null));
  return pending;
}
