// Server only: 학업 상담 answers are computed in app/api/pro.
import { effectiveCourses, evaluate } from "../engine";
import { activePlan, planned, sum, upcoming } from "../academic";
import { type Data } from "../types";
import { generate } from "./design";

export function advise(d: Data, q: string): string {
  {
    const p = activePlan(d),
      rows = evaluate(d.profile, d.courses, planned(p));
    if (/재수강|평점|성적|학점 회복/.test(q)) {
      const { attempts, code } = effectiveCourses(d.profile, d.courses);
      const active = new Set(
        d.courses
          .filter((c) => c.grade === "이수 중" && c.accepted !== false)
          .map(code),
      );
      const low = attempts
        .filter((c) => /^[CD]|^F/.test(c.grade) && !active.has(code(c)))
        .sort((a, b) => b.credits - a.credits)[0];
      return low
        ? low.name +
            "(" +
            low.grade +
            ")의 재수강 가능 여부를 확인하세요. 학점 시뮬레이터에서 기존 성적 대체 효과를 볼 수 있어요."
        : "낮은 성적(C 이하)의 재수강 후보가 없습니다. 학점 시뮬레이터에서 목표 평점에 필요한 평균을 확인하세요.";
    }
    if (/부담|분배|과부하/.test(q)) {
      const s = upcoming(p).sort((a, b) => sum(b.courses) - sum(a.courses))[0];
      return s
        ? "가장 무거운 학기는 " +
            s.year +
            "년 " +
            s.term +
            "입니다. " +
            sum(s.courses) +
            " / " +
            s.limit +
            "학점으로, " +
            (sum(s.courses) > s.limit
              ? "한도를 넘긴 과목을 옮겨 보세요."
              : "선수 조건이 없는 과목부터 분산해 보세요.")
        : "학기를 추가하면 부담을 비교할 수 있습니다.";
    }
    if (/추천|다음|수강/.test(q)) {
      if (!rows.some((r) => r.verified))
        return "학적에 맞는 공식 기준을 먼저 확인하세요.";
      let names: string[];
      try {
        names = planned(generate(d)).map((x) => x.name);
      } catch {
        return "계획 시작 학기와 학적 설정을 확인하세요.";
      }
      return names.length
        ? "이수 내역을 바탕으로 다음 학기에 " +
            names.join(", ") +
            " 과목을 추천합니다. 실제 개설 여부와 선수 조건을 확인하세요."
        : "개설 학기와 이수 내역을 고려한 추천 후보가 없습니다.";
    }
    const r =
      rows.find((r) =>
        q.replaceAll(" ", "").includes(r.title.replaceAll(" ", "")),
      ) || rows.find((r) => r.verified && r.status === "미충족");
    if (r && !r.verified) return r.title + " · 확인 필요 · " + r.description;
    return r
      ? r.title +
          " · 계획 포함 " +
          r.current +
          " / " +
          r.required +
          r.unit +
          " · " +
          r.description +
          " " +
          r.missing.join(", ")
      : "미충족으로 확인된 항목은 없습니다. 확인 필요 항목은 학과에 문의하세요.";
  }
}
