import { test, expect } from "@playwright/test";
test("과목 추가에서 다른 학과와 학점 미확인 교양을 검색하고 선택한다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("과목 추가", { exact: true }).click();
  const modal = page.getByRole("dialog");
  const name = modal.getByPlaceholder("과목명", { exact: true });
  const code = modal.locator('input[data-field="code"]');
  await name.fill("한국어 문학");
  await modal
    .getByRole("option", { name: /한국어문학의이해.*KOR1001/ })
    .click();
  await expect(code).toHaveValue("KOR1001");
  await expect(name).toHaveValue("한국어문학의이해");
  await expect(modal.getByLabel("학점", { exact: true })).toHaveValue("3");
  await code.fill("yce-1101");
  await code.press("ArrowDown");
  await code.press("Enter");
  await expect(name).toHaveValue("역사란무엇인가");
  await expect(modal.getByLabel("학점", { exact: true })).toHaveValue("");
  await name.fill("배드 민턴");
  await modal.getByRole("option", { name: /배드민턴.*번호 직접 입력/ }).click();
  await expect(code).toHaveValue("");
  await code.fill("hum2046");
  await modal.getByRole("option", { name: /HUM2046/ }).click();
  await expect(name).toHaveValue("인문학도를위한코딩(중급)");
  await modal
    .getByRole("combobox", { name: "성적", exact: true })
    .selectOption("A0");
  await modal.getByText("저장", { exact: true }).click();
  await expect(page.getByText("총 1과목")).toBeVisible();
});
test("학기별 과목 추가 검색에서 2027-1 개설 예정 과목을 사용한다", async ({
  page,
}) => {
  await page.goto("/#planner");
  await page.getByText("학기 추가", { exact: true }).click();
  await page.getByText("학기 저장").click();
  await page.getByText("과목 추가", { exact: true }).first().click();
  const dlg = page.getByRole("dialog");
  const input = dlg.getByLabel("과목명 또는 학정번호 검색");
  await dlg.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished)),
  );
  const initialBox = await dlg.boundingBox();
  expect(initialBox).not.toBeNull();
  await input.fill("NO_SUCH_COURSE_9999");
  await expect(dlg.getByText("검색 결과 0개")).toBeVisible();
  const emptyBox = await dlg.boundingBox();
  expect(emptyBox).toEqual(initialBox);
  // 개설 예정 목록에 없는 옛 과목은 계획 목록에 나오지 않는다.
  await input.fill("HUM2046");
  await expect(dlg.getByText("검색 결과 0개")).toBeVisible();
  await input.fill("ECO1001");
  await expect(
    dlg.getByRole("heading", { name: /경제학입문/ }),
  ).toBeVisible();
  const narrowedBox = await dlg.boundingBox();
  expect(narrowedBox).toEqual(initialBox);
  await input.fill("KOR-1001");
  await dlg
    .getByRole("button", { name: "한국어문학의이해 추가", exact: true })
    .click();
  await expect(dlg.getByPlaceholder("학정번호", { exact: true })).toHaveValue(
    "KOR1001",
  );
  await dlg.getByText("계획에 추가", { exact: true }).click();
  await expect(page.getByLabel("한국어문학의이해 이동")).toBeVisible();
});

test("학점이 비어 있던 대관 분반에 요람 학점과 직접 입력을 구분한다", async ({page}) => {
  await page.clock.setFixedTime(new Date("2026-12-23T01:00:00Z"));
  await page.route("**/api/yonsei", route => route.fulfill({status:503,body:""}));
  await page.goto("/#planner");
  await page.getByText("학기 추가", { exact: true }).click();
  await page.getByText("학기 저장").click();
  await page.getByText("과목 추가", { exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("과목명 또는 학정번호 검색");
  await input.fill("MAT2017");
  const choices = dialog.getByLabel("MAT2017 분반 선택");
  await expect(choices.locator("option")).toHaveCount(3);
  await expect(choices.locator("option").nth(1)).toContainText("요람 3학점");
  await choices.selectOption("MAT2017-02-00");
  await expect(choices).toHaveValue("MAT2017-02-00");
  await input.fill("BIO1102");
  const unconfirmed = dialog.getByLabel("BIO1102 분반 선택");
  await unconfirmed.selectOption("BIO1102-01-00");
  await expect(unconfirmed).toHaveValue("BIO1102-01-00");
  await expect(dialog.getByText("학점을 직접 확인해 입력하세요.")).toBeVisible();
});
