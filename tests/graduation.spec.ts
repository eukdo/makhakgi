import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const data = {
  profile: {
    school: "연세대학교 신촌캠퍼스",
    department: "전기전자공학부",
    year: 2022,
    track: "단일전공",
    scale: 4.3,
  },
  courses: [
    {
      id: "c1",
      code: "EEE4610",
      name: "전기전자종합설계",
      category: "전공필수",
      credits: 3,
      level: 4,
      year: 2026,
      term: "2학기",
      grade: "이수 중",
    },
    {
      id: "c2",
      code: "YCA1001",
      name: "채플(1)",
      category: "채플",
      credits: 0,
      level: 1,
      year: 2022,
      term: "1학기",
      grade: "P",
    },
  ],
  plans: [{ id: "p1", name: "기본 계획", semesters: [] }],
  active: "p1",
  target: 4,
};
const saved = JSON.stringify({
  app: "makhakgi",
  version: 1,
  demo: false,
  data,
});

const n = (
  id: string,
  title: string,
  published: string,
  extra: object = {},
) => ({
  id,
  title,
  url: "https://www.yonsei.ac.kr/bbs/sc/58/" + id + "/artclView.do",
  published,
  publisher: "학생지원팀(장학)",
  excerpt: "",
  topics: /장학/.test(title) ? ["장학"] : [],
  dates: [],
  ...extra,
});
const ee = (
  id: string,
  title: string,
  published: string,
  board: string,
  dates: object[] = [],
) => ({
  id: board + "-" + id,
  title,
  url: "https://ee.yonsei.ac.kr/ee/community/x.do?mode=view&articleNo=" + id,
  published,
  publisher: "전기전자공학부",
  excerpt: "",
  topics:
    board === "ee-career" ? ["취업·창업"] : /장학/.test(title) ? ["장학"] : [],
  dates,
  board,
});
const notices = [
  n("1", "주한영국문화원 IELTS 도전 장학생 선발 안내", "2026-12-18 11:46", {
    dates: [{ date: "2027-01-03", kind: "마감", context: "지원 마감일" }],
  }),
  n(
    "2",
    "2027학년도 1학기 미래캠퍼스 대학배정 장학금 신청 안내",
    "2026-12-17 10:00",
    {
      url: "https://www.yonsei.ac.kr/bbs/wj/104/2/artclView.do",
    },
  ),
  n("3", "OO장학회 신입생 장학금 안내", "2026-12-16 10:00"),
  n("5", "2027년 북한배경대학생 장학생 선발 안내", "2026-12-18 09:00"),
  ee(
    "486500",
    "[한국전력] 2027 보훈특별채용 공고",
    "2026-12-15 00:00",
    "ee-career",
  ),
  n(
    "4",
    "2027년 2월 학부 졸업신청 최종 확인 및 변경 안내",
    "2026-12-15 10:00",
    { publisher: "학사지원팀", topics: ["졸업"] },
  ),
  ee(
    "485642",
    "[학부] 2027년도 KC미래장학재단 장학생 모집 안내(~12/20(일))",
    "2026-11-25 00:00",
    "ee-academic",
    [{ date: "2026-12-20", kind: "마감", context: "~12/20" }],
  ),
  ee(
    "486432",
    "2027년 HD현대 Future Builders(장학생) 채용 안내(~12/27)",
    "2026-12-07 00:00",
    "ee-academic",
    [{ date: "2026-12-27", kind: "마감", context: "~12/27" }],
  ),
  ee(
    "486932",
    "[RIST] 2026년 하반기 포항산업연구원(RIST) 수시 채용(~1/18)",
    "2026-12-14 00:00",
    "ee-career",
    [{ date: "2027-01-18", kind: "마감", context: "~1/18" }],
  ),
  ee(
    "486272",
    "2027 HD현대 'Future Builders 채용' 런치설명회 및 채용상담회 (12/9)",
    "2026-12-03 00:00",
    "ee-career",
  ),
  ee(
    "486480",
    "[네이버] 2027 NAVER 동계 인턴십 OPEN (~1.10)",
    "2026-12-16 00:00",
    "ee-career",
    [{ date: "2027-01-10", kind: "마감", context: "~1.10" }],
  ),
  ee(
    "483182",
    "[삼성청년SW아카데미 모집] 17기 교육생 모집홍보",
    "2026-10-26 00:00",
    "ee-career",
  ),
];

test("졸업 체크리스트, 장학금 필터, 취업·진로", async ({ page }) => {
  test.skip(
    !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    "이 기기 저장 모드에서 확인",
  );
  await page.clock.setFixedTime(new Date("2026-12-19T02:30:00Z"));
  await page.addInitScript(
    (v) => localStorage.setItem("makhakgi.v1.guest", v),
    saved,
  );
  await page.route("**/api/notices", (r) =>
    r.fulfill({
      json: { notices, checked: "2026-12-19T02:00:00Z", failed: [] },
    }),
  );
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/#graduation");
  await expect(
    page.getByRole("heading", { name: "졸업 체크리스트" }),
  ).toBeVisible();
  await expect(
    page.getByText("전기전자종합설계 2026년 2학기 · 이수 중"),
  ).toBeVisible();
  await expect(page.getByText(/2027년 1월 5일 17:00/)).toBeVisible();
  await page
    .getByRole("button", { name: "졸업예비사정 확인 완료로 표시" })
    .click();
  await expect(
    page.getByRole("button", { name: "졸업예비사정 확인 완료 해제" }),
  ).toBeVisible();
  await page.getByLabel("점수").fill("905");
  await page.getByLabel("응시일").fill("2025-06-01");
  await expect(page.getByText("2027-06-01까지 유효")).toBeVisible();
  await expect(
    page.getByText("2027년 2월 학부 졸업신청 최종 확인 및 변경 안내"),
  ).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    ),
  ).toEqual([]);
  if (process.env.SHOTS)
    await page.screenshot({
      path: process.env.SHOTS + "/graduation.png",
      fullPage: true,
    });

  await page
    .getByRole("button", { name: "장학·취업", exact: true })
    .first()
    .click();
  await expect(
    page.getByText(
      "[학부] 2027년도 KC미래장학재단 장학생 모집 안내(~12/20(일))",
    ),
  ).toBeVisible();
  await expect(page.getByText("미래캠퍼스 대학배정")).toHaveCount(0);
  await page
    .getByRole("button", { name: /조건 안 맞는 공지 3개 보기/ })
    .click();
  await expect(page.getByText("미래캠퍼스(원주) 대상")).toBeVisible();
  await expect(page.getByText("북한이탈주민 대상")).toBeVisible();
  await page.getByRole("button", { name: "조건 안 맞는 공지 숨기기" }).click();
  await expect(page.getByText(/북한배경대학생/)).toHaveCount(0);
  // 해당한다고 켜면 그 대상 공지가 다시 보인다.
  await page.getByText("내 해당 사항").click();
  await page.getByRole("button", { name: "북한이탈주민" }).click();
  await expect(page.getByText(/북한배경대학생/)).toBeVisible();
  await page.getByRole("button", { name: "북한이탈주민" }).click();
  await expect(page.getByText(/북한배경대학생/)).toHaveCount(0);
  if (process.env.SHOTS)
    await page.screenshot({
      path: process.env.SHOTS + "/scholarships.png",
      fullPage: true,
    });
  await page.getByRole("button", { name: /^취업·진로/ }).click();
  await expect(
    page.getByText(
      "[RIST] 2026년 하반기 포항산업연구원(RIST) 수시 채용(~1/18)",
    ),
  ).toBeVisible();
  await expect(page.getByText(/보훈특별채용/)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /조건 안 맞는 공지 1개 보기/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^인턴/ }).click();
  await expect(page.getByText(/NAVER 동계 인턴십/)).toBeVisible();
  await expect(page.getByText(/RIST/)).toHaveCount(0);
  await page.getByRole("button", { name: "전체", exact: true }).click();
  const axe2 = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    axe2.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    ),
  ).toEqual([]);
  if (process.env.SHOTS)
    await page.screenshot({
      path: process.env.SHOTS + "/careers.png",
      fullPage: true,
    });
});
