import { expect, test } from "@playwright/test";

test("교수 이름으로 검색하고 붙여 넣은 태그를 교수별로 비교한다", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/#explore");
  const search = page.getByLabel("과목명 또는 학정번호 검색");
  await search.fill("유기준");
  const result = page.locator(".result").filter({hasText:"EEE2010"});
  await result.getByText("교수별 강의평", {exact:false}).first().click();
  for (const [name,text] of [["유기준","평점 4.52\n과제 없음 90% 보통 10%"],["정성욱","평점 4.12\n조모임 없음"]]) {
    await result.getByRole("button",{name:name+" 태그 입력"}).click();
    const dialog = page.getByRole("dialog").last();
    await dialog.getByLabel("교수별 요약 표").fill(text);
    await dialog.getByText("교수별 태그 저장").click();
    await expect(result.getByText(text.slice(3,7),{exact:true})).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThan(3);
  await page.reload();
  await search.fill("EEE2010");
  await expect(result.getByText("2명 저장")).toBeVisible();
  const group = page.getByRole("group",{name:"수업 스타일 태그"});
  await group.getByRole("button",{name:/^과제 없음/}).click();
  await expect(result).toBeVisible();
  await group.getByRole("button",{name:/^팀플 없음/}).click();
  await expect(result).toHaveCount(0);
});
