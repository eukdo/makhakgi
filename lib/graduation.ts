// 졸업 체크리스트: 학점 요건은 졸업요건 엔진 결과를 그대로 쓰고, 그 밖의
// 졸업 절차(종합설계, 설계학점, 영어 성적, 졸업신청, 심사 결과, 학위수여식)를
// 한 화면에 모은다. 날짜는 예년 학사 일정 기준이고 공지로 확인하게 한다.
import { effectiveCourses, evaluate } from "./engine";
import type { Notice } from "./notices";
import { nextDeadline, seoulToday } from "./notices";
import { termKey, type Course, type Data, type Result } from "./types";

/** 졸업 예정 시기: "2027-02" 또는 "2027-08". */
export type GradTerm = `${number}-${"02" | "08"}`;
export type English = { test: string; score: string; date: string };
export type GradState = {
  term?: GradTerm;
  done: Record<string, boolean>;
  english?: English;
};
export type Step = {
  id: string;
  title: string;
  detail: string;
  /** 자동 판정 결과. undefined면 사용자가 직접 체크한다. */
  auto?: boolean;
  /** 언제쯤 (예년 기준) */
  when?: string;
  link?: { label: string; url: string };
  /** 자동 판정이 없을 때 사용자가 숨길 수 있는 참고 항목 */
  optional?: boolean;
};

export const PORTAL = "https://portal.yonsei.ac.kr/";
const DESIGN = ["EEE4610", "ENG4005"];
/** 다가오는 졸업 시기 후보: 오늘 이후의 2월·8월 세 번. */
export function gradTerms(today = seoulToday()): GradTerm[] {
  const [y, m] = today.split("-").map(Number);
  const out: GradTerm[] = [];
  let year = y,
    half: "02" | "08" = m <= 2 ? "02" : m <= 8 ? "08" : "02";
  if (m > 8) year += 1;
  for (let i = 0; i < 3; i++) {
    out.push(`${year}-${half}` as GradTerm);
    if (half === "02") half = "08";
    else {
      half = "02";
      year += 1;
    }
  }
  return out;
}
export const termLabel = (t: GradTerm) =>
  t.slice(0, 4) + "년 " + +t.slice(5) + "월 졸업";

/** 졸업신청 최종 확인·변경 기간, 교무처 공지로 확인한 학기만. */
export const FINAL_APPLY: Partial<Record<GradTerm, { when: string; url: string }>> = {
  "2027-02": {
    when: "최종 2026년 12월 29일 09:00 ~ 2027년 1월 5일 17:00",
    url: "https://www.yonsei.ac.kr/bbs/sc/58/944986/artclView.do",
  },
};

/** 졸업 학기 기준 주요 일정(예년 연세대 학사 일정). */
export function schedule(term: GradTerm) {
  const y = +term.slice(0, 4);
  return term.endsWith("02")
    ? {
        lastTerm: y - 1 + "년 2학기",
        apply:
          FINAL_APPLY[term]?.when ??
          "2학기 말 공지로 확인 (2027년 2월 졸업은 12월 29일~1월 5일이었어요)",
        result: y + "년 2월 첫 주",
        ceremony: y + "년 2월 말",
      }
    : {
        lastTerm: y + "년 1학기",
        apply:
          FINAL_APPLY[term]?.when ?? "1학기 말 공지로 확인",
        result: y + "년 8월 첫 주",
        ceremony: y + "년 8월 말",
      };
}

/** 공인 영어 성적 만료일(응시일 + 2년). */
export function englishExpiry(e?: English) {
  if (!e?.date || !/^\d{4}-\d\d-\d\d$/.test(e.date)) return;
  const [y, m, d] = e.date.split("-").map(Number);
  const t = new Date(Date.UTC(y + 2, m - 1, d));
  return t.toISOString().slice(0, 10);
}

export function creditSummary(results: Result[]) {
  const checked = results.filter((r) => r.verified && r.required > 0);
  const met = checked.filter((r) => r.status === "충족");
  const pending = checked.filter(
    (r) => r.status === "이수 중" || r.status === "계획 반영 시 충족",
  );
  const unmet = checked.filter(
    (r) => r.status === "미충족" || r.status === "이수 중",
  );
  return { checked, met, pending, unmet };
}

export function gradSteps(data: Data, state: GradState): Step[] {
  const term = state.term ?? gradTerms()[0];
  const when = schedule(term);
  const results = evaluate(data.profile, data.courses);
  const credits = creditSummary(results);
  const chapel = results.find((r) => r.id === "chapel");
  const records = effectiveCourses(data.profile, data.courses);
  const isDesign = (c: Course) => DESIGN.includes(records.code(c));
  const byNewest = (a: Course, b: Course) => termKey(b) - termKey(a);
  const completed = records.passed.filter(isDesign).sort(byNewest)[0];
  const design = completed ?? data.courses.filter(isDesign).sort(byNewest)[0];
  const exp = englishExpiry(state.english);
  return [
    {
      id: "credits",
      title: "학점·지정 과목 요건",
      detail: credits.checked.length
        ? credits.unmet.length
          ? `${credits.checked.length}개 중 ${credits.met.length}개 충족. 남은 것: ` +
            credits.unmet
              .slice(0, 4)
              .map((r) => `${r.title} ${r.current}/${r.required}${r.unit}`)
              .join(", ") +
            (credits.unmet.length > 4 ? " 외" : "")
          : "대학요람 기준 학점 요건을 모두 채웠어요."
        : "이수 과목을 넣으면 자동으로 계산해요.",
      auto: credits.checked.length ? !credits.unmet.length : false,
    },
    {
      id: "design",
      title: "종합설계 (졸업 작품)",
      detail: design
        ? `${design.name} ${design.year}년 ${design.term} · ${design.grade}${design.accepted === false ? " (미인정)" : ""}`
        : "전기전자공학부는 별도 졸업논문 대신 전공필수 '전기전자종합설계(EEE4610)'를 들어요. AIM캡스톤디자인(ENG4005)으로 대체할 수 있어요.",
      auto: !!completed,
    },
    {
      id: "chapel",
      title: "채플 4회",
      detail: chapel
        ? `${chapel.current}/${chapel.required}회 통과`
        : "채플 이수 횟수를 확인하세요.",
      auto: chapel ? chapel.status === "충족" : undefined,
    },
    {
      id: "abeek",
      title: "공학인증(ABEEK) 설계 12학점",
      detail:
        "공학인증 대상자만 해당해요(13학번 이후 설계 12학점). 대상인지와 설계학점 합계는 포털 졸업예비사정에서 확인하세요.",
      optional: true,
    },
    {
      id: "english",
      title: "영어 성적",
      detail: state.english?.score
        ? `${state.english.test || "공인 성적"} ${state.english.score}` +
          (exp ? ` · ${exp}까지 유효` : "")
        : "2022 대학요람 전기전자공학부 항목에는 영어 졸업 조건이 없어요. 취업·대학원 지원용 성적(보통 2년 유효)을 적어 두면 만료일을 알려 드려요.",
      auto: state.english?.score ? !exp || exp >= seoulToday() : undefined,
      optional: true,
    },
    {
      id: "precheck",
      title: "졸업예비사정 확인",
      detail:
        "포털 학사정보시스템에서 학점취득현황과 졸업예비사정을 열어 이 앱 계산과 다른 곳이 없는지 봐요.",
      when: when.lastTerm + " 시작 전",
      link: { label: "연세포털", url: PORTAL },
    },
    {
      id: "tuition",
      title: "마지막 학기 등록",
      detail: "졸업 학기에도 등록금을 내야 졸업 예정 증명서가 나와요.",
      when: when.lastTerm + " 등록 기간",
    },
    {
      id: "apply",
      title: "졸업신청",
      detail:
        "포털 → 학사정보시스템 → 졸업 → 졸업신청. 부전공·복수전공이 없으니 단일전공으로 저장하면 돼요. 최종 기간이 지나면 신청도 변경도 할 수 없어요.",
      when: when.apply,
      link: FINAL_APPLY[term]
        ? { label: "졸업신청 공지", url: FINAL_APPLY[term].url }
        : { label: "연세포털", url: PORTAL },
    },
    {
      id: "result",
      title: "졸업 심사 결과 조회",
      detail: "학사정보시스템 → 학사관리 → 졸업 → 졸업심사결과조회.",
      when: when.result,
      link: { label: "연세포털", url: PORTAL },
    },
    {
      id: "ceremony",
      title: "학위복·학위수여식",
      detail: "학위복 대여와 졸업 사진 일정은 공지에 따로 나와요.",
      when: when.ceremony,
      optional: true,
    },
  ];
}

export const isDone = (s: Step, state: GradState) =>
  s.auto ?? !!state.done[s.id];

/** 졸업 관련 공지(졸업신청·학위수여식 등), 마감이 가까운 것부터. */
export function graduationNotices(notices: Notice[], today = seoulToday()) {
  return notices
    .filter(
      (n) =>
        /졸업|학위수여|학위복|조기\s*졸업/.test(n.title) &&
        !/대학원|석사|박사|학위논문/.test(n.title),
    )
    .map((n) => ({ n, next: nextDeadline(n, today) }))
    .sort(
      (a, b) =>
        (a.next?.left ?? 999) - (b.next?.left ?? 999) ||
        b.n.published.localeCompare(a.n.published),
    );
}
