import { test, expect } from "@playwright/test";
test("계획 과목의 강의 정보에서 개설 기록과 강의계획서 바로가기 확인", async ({
  page,
}) => {
  await page.route("**/api/yonsei", (r) =>
    r.fulfill({ status: 503, body: "{}" }),
  );
  await page.goto("/");
  await page.goto("/#courses");
  await page.goto("/#planner");
  await page.getByRole("button", { name: "AI 수강 설계", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("시작 연도").fill("2027");
  await dialog.getByLabel("설계 기간").selectOption("1");
  await dialog.getByLabel("시간표 적용 방식").selectOption("practice");
  await dialog.getByText("추천 계획 미리보기").click();
  await dialog.getByText("새 계획으로 저장").click();
  await page
    .getByRole("button", { name: /강의 정보$/ })
    .first()
    .click();
  const info = page.getByRole("dialog", { name: "강의 정보" });
  await expect(
    info.getByText(/2027-1학기 · 개설 예정 · \d+개 분반/).first(),
  ).toBeVisible();
  await expect(
    info.getByText("교양 공지 연결 실패 · 저장된 자료 사용"),
  ).toBeVisible();
  await expect(info.getByText(/평가/)).toHaveCount(0);
  const link = info.getByRole("link", { name: /강의계획서 보기$/ });
  await expect(link).toHaveAttribute("href", /underwood1\.yonsei\.ac\.kr/);
  await expect(link).toHaveAttribute("target", "_blank");
});
