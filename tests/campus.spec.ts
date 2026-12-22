import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import items from "./fixtures/yonsei-notices.json";

// The server reads the school's RSS; here the browser call is answered with
// notices shaped like the real feed (taken 2026-12-18).
const notices = (items as string[][]).map(
  ([title, link, published, publisher, excerpt], i) => ({
    id: String(i),
    title: title.replace(/\}$/, ""),
    url: "https://www.yonsei.ac.kr" + link.split("?")[0],
    published: published.slice(0, 16),
    publisher,
    excerpt,
    topics: /장학/.test(title) ? ["장학"] : [],
    dates:
      i === 3
        ? [{ date: "2027-01-15", kind: "마감", context: "신청 기간" }]
        : [],
  }),
);

test("오늘 한눈에, 공지·마감, 마일리지, 학교 서비스", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T02:30:00Z"));
  await page.route("**/api/notices", (r) =>
    r.fulfill({ json: { notices, checked: "2026-12-18T02:00:00Z" } }),
  );
  await page.goto("/");
  // An empty guest record still starts with the onboarding screen.
  await page
    .getByRole("button", { name: "공지·마감", exact: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "공지·마감" })).toBeVisible();
  await expect(page.getByText("D-28").first()).toBeVisible();
  await page.getByRole("button", { name: "장학", exact: true }).click();
  await expect(page.getByText("대표홈페이지 서비스 일시 중지")).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    ),
  ).toEqual([]);

  await page.getByRole("button", { name: "마일리지", exact: true }).click();
  await page.getByRole("button", { name: "과목 추가" }).click();
  await page.getByLabel("과목명").fill("회로이론");
  await page.getByLabel("지난 커트라인").fill("30");
  await expect(
    page.getByText("지난 커트라인", { exact: false }).last(),
  ).toBeVisible();
  await expect(page.getByText(/\/ 72 사용/)).toBeVisible();

  await page.getByRole("button", { name: "학교 서비스", exact: true }).click();
  await expect(page.getByRole("link", { name: /LearnUs/ })).toHaveAttribute(
    "href",
    "https://ys.learnus.org/",
  );
});

test("홈: 다음 수업, 강의실, 국제캠 셔틀, 학식", async ({ page }) => {
  const course = (
    code: string,
    name: string,
    time: string,
    campus: string,
  ) => ({
    id: code,
    code,
    name,
    category: "전공선택",
    credits: 3,
    level: 3000,
    year: 2026,
    term: "2학기",
    grade: "이수 중",
    meeting: {
      section: code + "-01-00",
      time,
      campus,
      sourceTerm: "2026-2학기",
      source: "편람",
    },
  });
  const data = {
    profile: {
      school: "연세대학교 신촌캠퍼스",
      department: "전기전자공학부",
      year: 2022,
      track: "단일전공",
      scale: 4.3,
    },
    courses: [
      course("EEE3310", "디지털집적회로", "수2,3", "신촌"),
      course("EEE4610", "캡스톤디자인", "수5,6", "국제"),
    ],
    plans: [{ id: "p1", name: "기본 계획", semesters: [] }],
    active: "p1",
    target: 4,
  };
  await page.addInitScript(
    (v) => localStorage.setItem("makhakgi.v1.guest", v),
    JSON.stringify({ app: "makhakgi", version: 1, demo: false, data }),
  );
  // Wednesday 2026-12-16, 09:20 in Seoul.
  await page.clock.setFixedTime(new Date("2026-12-16T00:20:00Z"));
  await page.route("**/api/notices", (r) =>
    r.fulfill({ json: { notices, checked: "2026-12-16T00:00:00Z" } }),
  );
  await page.route("**/api/meals", (r) =>
    r.fulfill({
      json: {
        idx: "9188",
        title: "무악학사 식당 주간식단 (2026. 12. 14. ~ 12. 18.)",
        url: "https://dorm.yonsei.ac.kr/board/?mode=V&idx=9188&id=foodbus",
        from: "2026-12-14",
        until: "2026-12-18",
        images: [],
        checked: "2026-12-16T00:00:00Z",
      },
    }),
  );
  const hall = (name: string, item: string) => ({
    campus: "신촌",
    name,
    hours: "점심 : 11:00~14:00",
    corners: [{ name: "중식", items: [{ name: item, price: "6,500원" }] }],
  });
  await page.route("**/api/campus-menu", (r) =>
    r.fulfill({
      json: {
        week: "2026-12-14",
        days: Array(7).fill([hall("맛나샘", "순두부짬뽕탕"), hall("무악2학사", "오돈두루치기")]),
      },
    }),
  );
  await page.goto("/");
  const next = page.getByRole("status").filter({ hasText: "다음 수업" });
  await expect(next).toContainText("디지털집적회로");
  await expect(next).toContainText("40분 뒤 시작");

  await page.getByRole("button", { name: "디지털집적회로 강의실 입력" }).click();
  const room = page.getByRole("textbox", { name: "디지털집적회로 강의실" });
  await room.fill("제3공학관 C042");
  await room.press("Enter");
  await expect(next).toContainText("제3공학관 C042");

  await expect(page.getByText(/11:30.*신촌 출발 셔틀/)).toBeVisible();
  await page.getByRole("button", { name: "국제 → 신촌" }).click();
  await expect(page.locator(".shuttle-times b").first()).toHaveText("09:30");
  await page.getByRole("button", { name: "백양누리 → 무악" }).click();
  await expect(page.locator(".shuttle-times b").first()).toHaveText("12:35");
  await expect(
    page.getByRole("link", { name: /무악학사 식당 주간식단/ }),
  ).toBeVisible();
  await expect(page.getByText("순두부짬뽕탕")).toBeVisible();
  await page.getByRole("button", { name: "무악2학사" }).click();
  await expect(page.getByText("오돈두루치기")).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    ),
  ).toEqual([]);
});
