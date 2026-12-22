import { test, expect } from "@playwright/test";
async function selectCurriculum(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.goto("/#courses");
  await expect(page.getByText("총 0과목")).toBeVisible();
}
const csv =
  "학정번호,과목명,학점,성적,수강연도,수강학기\nEEE2010,기초회로이론,3,A0,2024,1학기";
test("온보딩, 등록, 자동 저장, 실행 취소, 데모 격리", async ({ page }) => {
  await selectCurriculum(page);
  await page.getByText("가져오기", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "courses.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByText("1개 저장")).toBeDisabled();
  await page.getByLabel(/원본과 비교/).check();
  await page.getByText("1개 저장").click();
  await expect(page.getByText("총 1과목")).toBeVisible();
  await page.reload();
  await page.getByLabel("기초회로이론 삭제").click();
  await page.getByRole("dialog").getByText("삭제", { exact: true }).click();
  await page.getByText("실행 취소").click();
  await expect(page.getByText("총 1과목")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("기초회로이론", { exact: true })).toHaveCount(0);
  await expect(page.getByText("127학점 남음").first()).toBeVisible();
});
test("계획, 과목 이동, 예상 성적과 졸업요건", async ({ page }) => {
  await selectCurriculum(page);
  await page.goto("/#planner");
  await page.getByText("새 계획").click();
  await page.getByLabel("계획 이름", { exact: true }).fill("계획 B");
  await page.getByText("저장", { exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByText("학기 추가", { exact: true }).click();
    await page.getByText("학기 저장").click();
  }
  await page.getByText("과목 탐색", { exact: true }).click();
  await page.getByLabel("과목명 또는 학정번호 검색").fill("EEE3530");
  await page.getByLabel("컴퓨터구조 추가", { exact: true }).click();
  await expect(page.getByText("추가됨")).toBeVisible();
  await page.getByRole("button", { name: "수강·시간표", exact: true }).click();
  await page.getByLabel("컴퓨터구조 이동", { exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /년/ }).click();
  await page.getByText("학점 시뮬레이터", { exact: true }).click();
  await page
    .getByLabel("컴퓨터구조 예상 성적", { exact: true })
    .selectOption("A0");
  await page.getByLabel("목표 평점").fill("4.3");
  await expect(page.getByText("현재 조건에서 달성 불가")).toBeVisible();
  await page.getByText("졸업요건", { exact: true }).click();
  await page.getByText("계획 반영", { exact: true }).click();
  await expect(page.getByText("3 / 130학점")).toBeVisible();
});
test("모바일 키보드 및 직접 추가", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("과목 추가", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[data-field="code"]').fill("EEE3310");
  await dialog
    .getByRole("combobox", { name: "성적", exact: true })
    .selectOption("A0");
  await dialog.getByText("저장", { exact: true }).click();
  await expect(page.getByText("총 1과목")).toBeVisible();
  await page.getByLabel("메뉴 열기").click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  for (const path of ["planner", "gpa", "requirements", "explore", "courses"]) {
    await page.goto("/#" + path);
    await page.waitForTimeout(350);
    expect
      .soft(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path,
      )
      .toBeLessThanOrEqual(390);
    await page.screenshot({ path: "tmp/mobile-" + path + ".png" });
  }
});

test("직접 등록 계획, 자동 설계, 근거, 기기 백업과 복원", async ({ page }) => {
  await selectCurriculum(page);
  await page.goto("/#planner");
  await page.getByText("AI 수강 설계", { exact: true }).click();
  await page
    .getByRole("group", { name: /전공 관심 분야/ })
    .getByRole("button", { name: "반도체와 소자" })
    .click();
  await page.getByText("추천 계획 미리보기").click();
  await page.getByText("새 계획으로 저장").click();
  await expect(
    page.getByRole("heading", { name: "AI 수강 계획 2" }),
  ).toBeVisible();
  await page.getByText("과목 추가", { exact: true }).first().click();
  await page.getByText("목록에 없는 과목 직접 입력").click();
  const modal = page.getByRole("dialog");
  await modal.getByPlaceholder("학정번호", { exact: true }).fill("TES1000");
  await modal.getByPlaceholder("과목명", { exact: true }).fill("임시과목");
  await modal.getByText("계획에 추가", { exact: true }).click();
  await expect(page.getByLabel("임시과목 이동")).toBeVisible();
  await page.getByRole("button", { name: /계정 및 데이터/ }).click();
  const file = page.waitForEvent("download");
  await page.getByText("백업 다운로드").click();
  const path = await (await file).path();
  page.on("dialog", (dlg) => dlg.accept());
  await page.getByText("데이터 삭제").click();
  await expect(page.getByLabel("임시과목 이동")).toHaveCount(0);
  await page.getByRole("button", { name: /계정 및 데이터/ }).click();
  await page.getByLabel("백업 JSON").setInputFiles(path);
  await expect(page.getByLabel("임시과목 이동")).toBeVisible();
  await page.goto("/#requirements");
  await page.getByText("전공필수", { exact: true }).click();
  await expect(
    modal.getByRole("link", { name: "졸업기준 일람표" }),
  ).toHaveAttribute("href", /click-yonsei/);
  await expect(modal.getByRole("link", { name: "교과과정표" })).toHaveAttribute(
    "href",
    /yonsei\.ac\.kr\/bbs\/sc\/61\//,
  );
});
