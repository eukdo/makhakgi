import { describe, expect, it } from "vitest";
import {
  extractDates,
  parseNoticeRss,
  upcoming,
  withDates,
} from "@/lib/notices";

const rss = `<rss version="2.0"><channel><title>RSS 게시판 2.0</title>
<item>
<title><![CDATA[주한영국문화원 IELTS 도전 장학생 선발 안내}]]></title>
<link>/bbs/sc/58/945047/artclView.do?layout=unknown</link>
<pubDate>2026-12-18 11:46:14.0</pubDate>
<author>학생지원팀(장학)</author>
<description><![CDATA[✔ 선발 인원: 5명⏰ 지원 마감일✔ 2027년 1월 3일(일)💬 제출 ]]></description>
</item>
<item>
<title><![CDATA[2027 드림리더 장학생 (4기) 모집}]]></title>
<link>/bbs/sc/58/945044/artclView.do?layout=unknown</link>
<pubDate>2026-12-18 09:46:26.0</pubDate>
<author>장학취업팀</author>
<description><![CDATA[DB김준기문화재단에서 &#039;2027 드림리더 장학생 4기&#039;를 모집합니다.&amp;#9312; 접수기간: 12.22.(월) ~ 1.9.(금) 평점 3.5 이상]]></description>
</item>
<item><title>bad</title><link>https://evil.example/x</link><pubDate>2026-12-18 09:00:00.0</pubDate></item>
</channel></rss>`;

describe("notice feed", () => {
  it("parses items, strips the stray brace and decodes entities", () => {
    const items = parseNoticeRss(rss);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: "945047",
      title: "주한영국문화원 IELTS 도전 장학생 선발 안내",
      url: "https://www.yonsei.ac.kr/bbs/sc/58/945047/artclView.do",
      published: "2026-12-18 11:46",
      publisher: "학생지원팀(장학)",
    });
    expect(items[0].topics).toContain("장학");
    expect(items[1].excerpt).toContain("'2027 드림리더 장학생 4기'");
    expect(items[1].excerpt).toContain("①");
  });

  it("finds deadlines, rolls a yearless date into next year, keeps the end of a range", () => {
    const [a, b] = parseNoticeRss(rss).map(withDates);
    expect(a.dates).toEqual([
      expect.objectContaining({ date: "2027-01-03", kind: "마감" }),
    ]);
    expect(b.dates.map((d) => [d.date, d.kind])).toEqual([
      ["2027-01-09", "마감"],
    ]);
  });

  it("ignores bare decimals and dates without a deadline or event word", () => {
    expect(
      extractDates("평점 3.5 이상, 2.5억 지원", "2026-12-18 10:00"),
    ).toEqual([]);
    expect(
      extractDates("2026년 3월 2일 개강을 축하합니다", "2026-02-20 10:00"),
    ).toEqual([]);
    expect(
      extractDates("설명회 일시: 2026. 3. 10.(화)", "2026-02-20 10:00")[0],
    ).toMatchObject({
      date: "2026-03-10",
      kind: "일정",
    });
  });

  it("does not read an activity or work period as a deadline", () => {
    // 944798 (IDH) and 944832 (메이커스페이스), both closed in mid December.
    expect(
      extractDates(
        "휴학생 포함) 2. 활동기간 및 지원내용 가. 활동기간: 2027년 1월 1일 ~ 12월 31일 (1년간) 3. 신청기간: 2026년 12월 1일(화) ~ 12월 15일(화)",
        "2026-12-04 11:11",
      ).filter((d) => d.kind === "마감").map((d) => d.date),
    ).toEqual(["2026-12-15"]);
    expect(
      extractDates(
        "모집 ■ 근로 기간: 2026. 12. 21.(월) ~ 2027. 2. 26.(금) ■ 지원 마감: 2026. 12. 14.(월) 23:59까지",
        "2026-12-09 00:00",
      ).filter((d) => d.kind === "마감").map((d) => d.date),
    ).toEqual(["2026-12-14"]);
  });

  it("reads the end of the grade correction period, not of the exams", () => {
    // 945058
    const dates = extractDates(
      "가. 기말고사: 2026. 12. 15.(화) ~ 12. 21.(월) 나. 성적확인 및 정정: 2026. 12. 29.(화) ~ 2027. 1. 4.(월) 다. 성적등재: 2027. 1. 6.(수) 15:00 부터",
      "2026-12-21 11:15",
    );
    expect(dates.filter((d) => d.kind === "마감").map((d) => d.date)).toEqual([
      "2027-01-04",
    ]);
  });

  it("lists upcoming deadlines soonest first within the window", () => {
    const notices = parseNoticeRss(rss).map(withDates);
    const list = upcoming(notices, "2026-12-20", 30);
    expect(list.map((x) => [x.notice.id, x.left])).toEqual([
      ["945047", 14],
      ["945044", 20],
    ]);
    expect(upcoming(notices, "2027-01-05", 30).map((x) => x.notice.id)).toEqual(
      ["945044"],
    );
  });
});
