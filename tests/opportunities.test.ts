import { describe, expect, it } from "vitest";
import { EE_BOARDS, parseBoardList } from "@/lib/boards";
import {
  careerFit,
  careerKind,
  isCareer,
  isScholarship,
  meFrom,
  scholarshipFit,
  type Me,
} from "@/lib/opportunities";
import {
  gradSteps,
  gradTerms,
  englishExpiry,
  graduationNotices,
  schedule,
} from "@/lib/graduation";
import { withDates, type Notice } from "@/lib/notices";
import { initialProfile, type Data } from "@/lib/types";

// Shaped like ee.yonsei.ac.kr list pages (2026-12): a table whose title cell
// holds the link, then writer and date; a pinned row repeats a post.
const row = (
  no: string,
  id: number,
  title: string,
  date: string,
  board = "academic_notice",
) =>
  `<tr><td>${no}</td><td class="b-td-left"><div class="b-title-box"><a href="?mode=view&amp;articleNo=${id}&amp;article.offset=0&amp;articleLimit=10" title="${title} 자세히 보기">${title}<span class="b-new">신규게시글</span></a></div><div class="b-m-con"><span class="b-writer">전기전자공학부</span><span class="b-date">${date}</span></div></td><td>전기전자공학부</td><td>${date}</td></tr>`;
const academic = `<table><tbody>
${row("공지", 481309, "[공지] [대학원] 학위논문심사 진행 언어 안내", "2026.10.01")}
${row("1212", 487233, "[학부]2027학년도 1학기 AI융합심화전공 선발 안내", "2026.12.17")}
${row("1209", 486432, "2027년 HD현대 Future Builders(장학생) 채용 안내(~12/27)", "2026.12.07")}
${row("1206", 485642, "[학부] 2027년도 KC미래장학재단 장학생 모집 안내(~12/20(일))", "2026.11.25")}
${row("1210", 486476, "삼성 네트워크 사업부 (박사)연구장학생 선발 안내", "2026.12.07")}
${row("공지", 481309, "[공지] [대학원] 학위논문심사 진행 언어 안내", "2026.10.01")}
</tbody></table>`;
const career = `<table><tbody>
${row("1300", 486932, "[RIST] 2026년 하반기 포항산업연구원(RIST) 수시 채용(~1/18)", "26.12.14", "career_notice")}
${row("1298", 486272, "2027 HD현대 &#39;Future Builders 채용&#39; 런치설명회 및 채용상담회 (12/9)", "26.12.03", "career_notice")}
${row("1296", 484705, "[네이버] 2027 NAVER 동계 인턴십 OPEN (~11.23)", "26.11.16", "career_notice")}
${row("1293", 483182, "[삼성청년SW아카데미 모집] 17기 교육생 모집홍보", "26.10.26", "career_notice")}
</tbody></table>`;

const me = meFrom(
  { department: "전기전자공학부", year: 2022 },
  new Date("2026-12-19"),
);
const notice = (
  title: string,
  excerpt = "",
  extra: Partial<Notice> = {},
): Notice =>
  withDates({
    id: title,
    title,
    url: "https://www.yonsei.ac.kr/bbs/sc/58/1/artclView.do",
    published: "2026-12-18 10:00",
    publisher: "장학취업팀",
    excerpt,
    topics: /장학/.test(title) ? ["장학"] : [],
    ...extra,
  });

describe("department boards", () => {
  it("reads links and dates, drops the pinned duplicate", () => {
    const list = parseBoardList(academic, EE_BOARDS[0]);
    expect(list.map((n) => n.id)).toEqual([
      "ee-academic-481309",
      "ee-academic-487233",
      "ee-academic-486432",
      "ee-academic-485642",
      "ee-academic-486476",
    ]);
    expect(list[1]).toMatchObject({
      title: "[학부]2027학년도 1학기 AI융합심화전공 선발 안내",
      published: "2026-12-17 00:00",
      url: "https://ee.yonsei.ac.kr/ee/community/academic_notice.do?mode=view&articleNo=487233",
      board: "ee-academic",
    });
    expect(list[3].dates).toEqual([
      expect.objectContaining({ date: "2026-12-20", kind: "마감" }),
    ]);
  });
  it("reads two-digit years and (~1/18) deadlines on the career board", () => {
    const list = parseBoardList(career, EE_BOARDS[1]);
    expect(list[0].published).toBe("2026-12-14 00:00");
    expect(list[0].dates[0]).toMatchObject({
      date: "2027-01-18",
      kind: "마감",
    });
    expect(list[1].title).toContain("'Future Builders 채용'");
    expect(list.every((n) => n.topics.includes("취업·창업"))).toBe(true);
    expect(list.map(careerKind)).toEqual([
      "채용",
      "설명회·상담",
      "인턴",
      "교육·프로그램",
    ]);
  });
});

describe("scholarship filter", () => {
  it("knows the owner is a graduating 4th-year", () => {
    expect(me).toMatchObject({ grade: 4, graduating: true, admission: 2022 });
    expect(
      meFrom({ department: "x", year: 2025 }, new Date("2026-02-10")).grade,
    ).toBe(1);
  });
  it("drops what cannot apply and keeps what can", () => {
    const fit = (t: string, e = "", x: Partial<Notice> = {}) =>
      scholarshipFit(notice(t, e, x), me);
    expect(
      fit("2026학년도 2학기 미래캠퍼스 대학배정 장학금", "", {
        url: "https://www.yonsei.ac.kr/bbs/wj/104/1/artclView.do",
      }).fit,
    ).toBe("제외");
    expect(fit("삼성 네트워크 사업부 (박사)연구장학생 선발 안내").fit).toBe(
      "제외",
    );
    expect(
      fit("OO장학회 장학생 모집", "지원 자격: 2~3학년 재학생").reasons,
    ).toEqual(["2·3학년 대상"]);
    expect(fit("OO장학회 장학생 모집", "졸업예정자는 제외").fit).toBe("제외");
    expect(fit("신입생 장학금 안내").fit).toBe("제외");
    expect(fit("OO장학재단 이공계 장학생", "3~4학년, 평점 3.5 이상").fit).toBe(
      "맞음",
    );
    expect(fit("OO장학재단 장학생", "간호대학 재학생").fit).toBe("확인 필요");
    expect(
      fit("[학부] KC미래장학재단 장학생 모집", "", { board: "ee-academic" })
        .reasons,
    ).toContain("학부 공지");
  });
  it("tells scholarships and careers apart, skipping staff hiring", () => {
    expect(isScholarship(notice("국가근로 장학생 모집"))).toBe(true);
    expect(isCareer(notice("공과대학 행정1팀 계약직원 채용 안내"))).toBe(false);
    expect(isCareer(notice("2027 상반기 현대자동차 채용설명회"))).toBe(true);
  });
});

describe("graduation checklist", () => {
  const data: Data = {
    profile: { ...initialProfile, department: "전기전자공학부", year: 2022 },
    courses: [
      {
        id: "1",
        code: "EEE4610",
        name: "전기전자종합설계",
        category: "전공필수",
        credits: 3,
        level: 4,
        year: 2026,
        term: "2학기",
        grade: "A0",
      },
    ],
    plans: [],
    active: "",
    target: 0,
  };
  it("checks the capstone automatically and dates the procedure by term", () => {
    const steps = gradSteps(data, { done: {}, term: "2027-02" });
    expect(steps.find((s) => s.id === "design")?.auto).toBe(true);
    expect(steps.find((s) => s.id === "credits")?.auto).toBe(false);
    expect(steps.find((s) => s.id === "apply")?.when).toContain(
      "2027년 1월 5일 17:00",
    );
    expect(schedule("2027-08").lastTerm).toBe("2027년 1학기");
  });
  it("offers the next graduation terms and English expiry", () => {
    expect(gradTerms("2026-12-19")).toEqual(["2027-02", "2027-08", "2028-02"]);
    expect(gradTerms("2027-03-02")).toEqual(["2027-08", "2028-02", "2028-08"]);
    expect(
      englishExpiry({ test: "TOEIC", score: "900", date: "2025-06-01" }),
    ).toBe("2027-06-01");
  });
  it("picks undergraduate graduation notices", () => {
    const list = graduationNotices([
      notice("2027년 2월 학부 졸업신청 최종 확인 및 변경 안내"),
      notice("[대학원] 학위논문심사 진행 언어 안내"),
    ]);
    expect(list.map((x) => x.n.title)).toEqual([
      "2027년 2월 학부 졸업신청 최종 확인 및 변경 안내",
    ]);
  });
});

it("does not take freshman scholarships for jobs", () => {
  expect(isCareer(notice("OO장학회 신입생 장학금 안내"))).toBe(false);
  expect(
    isCareer(notice("2027년 HD현대 Future Builders(장학생) 채용 안내")),
  ).toBe(true);
});

describe("special-target filter", () => {
  const fit = (t: string, e = "", traits: Me["traits"] = []) =>
    scholarshipFit(notice(t, e), { ...me, traits });
  it("hides scholarships only for groups I am not in", () => {
    expect(fit("2027 북한배경대학생 장학생 선발 안내")).toEqual({
      fit: "제외",
      reasons: ["북한이탈주민 대상"],
    });
    expect(fit("남북하나재단 장학금 안내").fit).toBe("제외");
    expect(fit("OO재단 장학생 모집", "지원 대상: 다문화가정 대학생").fit).toBe(
      "제외",
    );
    expect(fit("장애대학생 학습지원 장학금").fit).toBe("제외");
    expect(fit("국가유공자 자녀 장학금 신청").fit).toBe("제외");
    expect(fit("OO장학회 장학생", "농어촌 출신 학생에 한함").fit).toBe("제외");
    expect(fit("2027 외국인 유학생 장학금").fit).toBe("제외");
    expect(fit("WISET 여학생 공학 장학 프로그램").fit).toBe("제외");
    // 내가 해당한다고 켜면 남는다.
    expect(fit("장애대학생 학습지원 장학금", "", ["장애"]).fit).not.toBe(
      "제외",
    );
  });
  it("keeps preference mentions and helper programs", () => {
    const v = fit("OO재단 이공계 장학생", "기초생활수급자 우대");
    expect(v.fit).toBe("맞음");
    expect(v.reasons).toContain("기초·차상위 등 저소득 우대");
    expect(fit("다문화 아동 학습 멘토 장학생 모집").fit).not.toBe("제외");
    expect(fit("OO군 인재육성재단 장학생 모집").fit).toBe("확인 필요");
  });
  it("filters careers too", () => {
    const c = (t: string, e = "") => careerFit(notice(t, e), me).fit;
    expect(c("2027 보훈특별채용 공고")).toBe("제외");
    expect(c("장애인 공개채용 안내")).toBe("제외");
    expect(c("외국인 유학생 채용박람회")).toBe("제외");
    expect(c("OO전자 경력직 채용")).toBe("제외");
    expect(c("특성화고 졸업자 채용")).toBe("제외");
    expect(c("석·박사 연구원 채용")).toBe("제외");
    expect(c("석·박사 및 학사 신입 채용")).toBe("맞음");
    expect(c("[네이버] 2027 NAVER 동계 인턴십 OPEN")).toBe("맞음");
    expect(c("외국인 유학생 멘토 모집")).toBe("맞음");
  });
});
