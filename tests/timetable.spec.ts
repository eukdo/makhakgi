import { test, expect } from "@playwright/test";
test("모바일에서 편람 실분반 설계와 저장, 빈 시간 채우기 및 미공개 학기 확인", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.goto("/#courses");
  await page.goto("/#planner");
  const ai = page.getByRole("button", { name: "AI 수강 설계", exact: true });
  await ai.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("시작 연도").fill("2027");
  await dialog.getByLabel("설계 기간").selectOption("1");
  await dialog.getByLabel("시간표 적용 방식").selectOption("only");
  const go = dialog.getByText("추천 계획 미리보기");
  await go.click();
  await expect(dialog.getByRole("alert")).toContainText("분반 자료가 없습니다");
  await dialog.getByLabel("시간표 적용 방식").selectOption("practice");
  await dialog.getByLabel("피할 시간").fill("월1,2");
  await go.click();
  await expect(dialog.getByText(/시간 겹침 없음/)).toBeVisible();
  await expect(dialog.getByText(/EEE\d+-\d+-\d+/).first()).toBeVisible();
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(4);
  await dialog.getByText("새 계획으로 저장").click();
  await page.reload();
  await expect(page.getByText(/EEE\d+-\d+-\d+/).first()).toBeVisible();
  await expect(
    page.getByText(/해당 학기 개설 예정 분반 · 시간 겹침 없음/),
  ).toBeVisible();
  await expect(page.getByText(/개설과 시간 미확인/)).toHaveCount(0);
  await ai.click();
  await dialog.getByLabel(/기존 과목을 고정/).check();
  await dialog.getByLabel("설계 기간").selectOption("1");
  await go.click();
  await expect(dialog.getByText(/기존 계획 유지/).first()).toBeVisible();
  await expect(dialog.getByText(/시간 겹침 없음/)).toBeVisible();
  await page.keyboard.press("Escape");
  const count = await page.locator(".plan-course").count();
  for (const [from, to] of [
    ["2027", "2028"],
    ["2028", "2027"],
  ]) {
    await page.getByLabel(from + "년 1학기 수정").click();
    await dialog.getByLabel("수강 연도").fill(to);
    await dialog.getByText("학기 저장").click();
    await page
      .getByRole("button", {
        name:
          "분반 맞추기",
      })
      .click();
    await expect(page.locator(".plan-course")).toHaveCount(count);
    await expect(page.getByText(/시간 겹침 없음/)).toBeVisible();
    await expect(page.getByText(/분반 미배정/)).toHaveCount(0);
  }
});
test("기본 설정으로 2027년 1학기 예정 분반과 2학기 미확인 상태를 구분한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.goto("/#courses");
  await page.goto("/#planner");
  await page.getByRole("button", { name: "AI 수강 설계", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("시작 연도").fill("2027");
  await d.getByLabel("시작 학기").selectOption("1학기");
  await d.getByText("추천 계획 미리보기").click();
  await expect(
    d.getByText(/해당 학기 개설 예정 분반 · 시간 겹침 없음/),
  ).toBeVisible();
  await expect(
    d.getByText(/2027년 2학기 · 편람 미확보로 개설·시간 미확인/),
  ).toBeVisible();
  await d.getByText("새 계획으로 저장").click();
  await page.reload();
  await expect(
    page.getByText(/해당 학기 개설 예정 분반 · 시간 겹침 없음/),
  ).toBeVisible();
  await expect(page.getByText(/2026-1학기 기준/)).toHaveCount(0);
});
test("성적표의 재수강을 제외하고 예상 사용과 취소를 구분한다", async ({
  page,
}) => {
  await page.goto("/#courses");
  await page.getByText("가져오기", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "repeat.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "학정번호,과목명,학점,성적,수강연도,수강학기,재수강\nEEE2010,기초회로이론,3,C0,2024,1학기,\nEEE2010,기초회로이론,3,B0,2025,1학기,예\nEEE2040,디지털논리회로,3,C0,2025,1학기,",
    ),
  });
  await page.getByLabel(/원본과 비교/).check();
  await page.getByText("3개 저장").click();
  await expect(page.getByText("총 3과목")).toBeVisible();
  await page.goto("/#gpa");
  await expect(page.getByText("남은 재수강권 5회")).toBeVisible();
  await page
    .getByLabel("재수강 과목 선택")
    .selectOption({ label: "디지털논리회로 · C0" });
  await page.getByText("재수강 추가").click();
  await expect(page.getByText("예상 성적 반영 후 4회 남음")).toBeVisible();
  await page.getByLabel(/재수강 취소/).click();
  await expect(page.getByText(/예상 성적 반영 후/)).toHaveCount(0);
  await expect(page.getByText("남은 재수강권 5회")).toBeVisible();
});
test("미공개 학기에 붙여넣은 분반 목록 안에서만 충돌을 피한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.goto("/#courses");
  await page.goto("/#planner");
  await page.getByRole("button", { name: "AI 수강 설계", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("시작 연도").fill("2027");
  await d.getByLabel("설계 기간").selectOption("1");
  await d.getByLabel("시간표 적용 방식").selectOption("only");
  await d.getByText(/최신 편람 가져오기/).click();
  await d
    .getByLabel("표 붙여넣기")
    .fill(
      "2027-1학기\tMAT1011-01-00\t3\t신촌\t월1,2(수3)\n2027-1학기\tMAT1011-02-00\t3\t신촌\t화3,4,5\n2027-1학기\tYCD1103-01-00\t3\t신촌\t수3,4,5",
    );
  await d.getByText("붙여넣은 분반 반영").click();
  await expect(d.getByText(/3분반을 읽었습니다/)).toBeVisible();
  await d.getByText("추천 계획 미리보기").click();
  await expect(d.getByText(/MAT1011-02-00/)).toBeVisible();
  await expect(d.getByText(/YCD1103-01-00/)).toBeVisible();
  await expect(d.getByText(/MAT1011-01-00/)).toHaveCount(0);
});
