import { test, expect } from "@playwright/test";

const reviews = `인공지능프로그래밍
강의평
4.51
과제
없음
조모임
없음
학점 비율
학점느님
출결
반영안함
시험 횟수
한 번
25년 2학기 수강자
설명을 정말 잘해 주시고 배울 점이 많아요. 강추합니다.`;

test("붙여 넣은 강의평으로 과목에 태그를 달고 꿀강·동강으로 거른다", async ({
  page,
}) => {
  await page.goto("/#explore");
  await page.getByRole("button", { name: "강의평 붙여넣기" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("강의평 텍스트").fill(reviews);
  await expect(dlg.getByLabel("강의평 과목")).toHaveValue("AIC2100");
  await dlg.getByRole("button", { name: "태그 뽑기" }).click();
  const result = dlg.getByRole("region", { name: "분석 결과" });
  // The first call compiles the server route in dev.
  await expect(result).toBeVisible({ timeout: 60000 });
  for (const chip of [
    "꿀강",
    "명강",
    "동강",
    "과제 없음",
    "출석 체크 없음",
    "시험 한 번",
  ])
    await expect(
      result.locator(".tag-chip").getByText(chip, { exact: true }),
    ).toBeVisible();
  await dlg.getByRole("button", { name: "태그 저장" }).click();
  await expect(dlg).toBeHidden();

  const tags = page.getByRole("group", { name: "수업 스타일 태그" });
  const tag = (name: string) =>
    tags.getByRole("button", { name: new RegExp("^" + name + " \\d") });
  await tag("꿀강").click();
  await expect(page.getByText("검색 결과 1개")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /인공지능프로그래밍/ }),
  ).toBeVisible();
  // Tags combine: every selected tag must match.
  await tag("동강").click();
  await tag("출석 체크 없음").click();
  await expect(page.getByText("검색 결과 1개")).toBeVisible();
  await tag("과제 많음|학점 너그러움").click();
  await expect(page.getByText("검색 결과 1개")).toBeVisible();
  // 동강 alone comes from the 2027 spring data, with no review needed.
  for (const name of ["꿀강", "출석 체크 없음", "학점 너그러움"])
    await tag(name).click();
  await expect(page.getByRole("heading", { name: /ECO1104/ })).toBeVisible();

  // Tags survive a reload (saved with the rest of the record).
  await page.reload();
  await tag("강의평 태그 있음").click();
  await expect(page.getByText("검색 결과 1개")).toBeVisible();
});
