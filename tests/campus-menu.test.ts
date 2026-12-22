import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hallsOn, menuPrice, parseCampusMenu } from "@/lib/campus-menu";

// www.yonsei.ac.kr 주간식단, 2026-12-21 week, two menus per corner.
const html = readFileSync("tests/fixtures/campus-menu.html", "utf8");

describe("교내 식당 메뉴", () => {
  const menu = parseCampusMenu(html, "2026-12-22");
  it("reads today's halls without 미래캠퍼스", () => {
    expect(menu.week).toBe("2026-12-21");
    const halls = hallsOn(menu, "2026-12-22")!;
    expect(halls.map((h) => h.name)).toEqual([
      "맛나샘", "어울샘(한경관)", "무악2학사", "Y프라자",
    ]);
    expect(halls[0].corners[0]).toEqual({
      name: "탕맛기픈",
      items: [
        { name: "순두부짬뽕탕", price: "5,800원" },
        { name: "돌솥날치알밥", price: "5,500원" },
      ],
    });
    // Sides of a set meal carry no price of their own.
    expect(
      halls[0].corners.find((c) => c.name === "샐러드바")!.items[0].price,
    ).toBeUndefined();
  });
  it("does not show last week's menu as today's", () => {
    expect(hallsOn(menu, "2026-12-28")).toBeNull();
  });
  it("formats prices", () => {
    expect(menuPrice("6,500원")).toBe("6,500원");
    expect(menuPrice("5800 6300")).toBe("5,800원 · 6,300원");
    expect(menuPrice("")).toBe("");
  });
  it("rejects a page without the data", () => {
    expect(() => parseCampusMenu("<html></html>", "2026-12-22")).toThrow();
  });
});
