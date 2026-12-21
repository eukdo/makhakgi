// Server only: AI 수강 설계 runs in app/api/pro so the browser never ships it.
// tests/pro-boundary.test.ts keeps client code from importing lib/server.
import {
  addedCost,
  arrange,
  bestArrangements,
  heavy,
  scheduleFor,
  type Arrangement,
  timetablePool,
  type TimetableOptions,
  type Meeting,
} from "../timetable";
import { catalog, reference, areas } from "../catalog";
import {
  activePlan,
  assign,
  nextSemester,
  planned,
  sum,
  warnings,
} from "../academic";
import { preferenceFor } from "../program-model";
import { candidates } from "../program-courses";
import { rulesFor } from "../schools";
// AI 수강 설계는 아직 연세대 학과표 필드(교양·RC 학점)를 쓴다.
import { programFor } from "../schools/yonsei/programs";
import { normalizeTitle, history, historicSubject } from "../history";
import { evaluate } from "../engine";
import { tagsFor } from "../instructors";
import { tagBonus, tagReason, videoInfo } from "../course-tags";
import {
  termKey,
  uid,
  type Data,
  type Subject,
  type Plan,
  type Semester,
  type Result,
} from "../types";
import {
  creditMix,
  firstTerm,
  humanities,
  liberal,
  liberalGoal,
  major,
  openRequirements,
  type Options,
} from "../recommender";

// Leave room for remaining requirements when an elective would only add total credits.
function electiveRoom(open: Result[]) {
  const gap = (id: string) => {
    const rule = open.find((r) => r.id === id);
    return rule ? Math.max(0, rule.required - rule.current) : 0;
  };
  const majorGap = Math.max(
    gap("major"),
    gap("core") + gap("required") + gap("elective"),
  );
  return (
    gap("total") -
    Math.max(majorGap, gap("upper")) -
    gap("common") -
    gap("liberal")
  );
}
export type DesignExtra = {
  /** Optional picks of an earlier draft, left out to offer another mix. */
  avoid?: Set<string>;
};
export function design(d: Data, opt: Options, extra: DesignExtra = {}) {
  // Every department designs from the same annual program rules and candidate list.
  const program = programFor(d.profile);
  const rules = program && rulesFor(d.profile);
  if (!program || !rules) throw new Error("학과 졸업 기준을 먼저 선택하세요.");
  const cohort = program;
  const available = candidates(cohort);
  // 전공 and 교양 interests rank their own kind of course.
  const pref = preferenceFor(d, available, opt.interests, opt.useGrades);
  const generalPref = opt.liberalInterests
    ? preferenceFor(d, available, opt.liberalInterests, opt.useGrades)
    : pref;
  const avoid = extra.avoid ?? new Set<string>();
  const tags = d.reviewTags ?? {};
  const bonus = (code: string) =>
    tagBonus(tags[code], videoInfo(code), opt.tagPreferences);
  const rank = (c: Subject) =>
    (liberal(c) ? generalPref : pref)(c.code) * 32 + bonus(c.code);
  // Courses this draft picked without a requirement naming them.
  const optional: string[] = [];
  const target = liberalGoal(opt.limit, opt.liberalTarget);
  const plan: Plan = {
    id: uid(),
    name: "AI 수강 계획 " + (d.plans.length + 1),
    semesters: opt.extend ? structuredClone(activePlan(d).semesters) : [],
  };
  const chosen: Semester[] = [];
  const last = opt.fillLast
    ? [...plan.semesters].sort((a, b) => termKey(b) - termKey(a))[0]
    : undefined;
  if (
    opt.fillLast &&
    (!last ||
      last.leave ||
      termKey(last) !== termKey(opt.start) ||
      !last.courses.length)
  )
    throw new Error("마지막 정규학기와 시작 학기를 확인하세요.");
  if (last) plan.semesters = plan.semesters.filter((s) => s !== last);
  const reasons: Record<string, string> = {};
  const scheduleNotes: string[] = [];
  // Up to three valid weeks per semester, cheapest first; index 0 is applied.
  const alternatives: Record<string, Arrangement[]> = {};
  const skippedByTime = new Map<string, string>();
  const totals = () => evaluate(d.profile, d.courses, planned(plan));
  const key = (code: string) => {
    const eq = rules.equivalents;
    return Object.hasOwn(eq, code) ? eq[code] : code;
  };
  const blocked = new Set(
    [...d.courses, ...planned(plan)]
      .filter(
        (c) => c.accepted !== false && !["F", "NP", "W"].includes(c.grade),
      )
      .map((c) => key(c.code)),
  );
  const slots = rules.requirements.flatMap((r) => r.slots ?? []);
  const titles = new Set(
    [...d.courses, ...planned(plan)]
      .filter(
        (c) => c.accepted !== false && !["W", "NP", "F"].includes(c.grade),
      )
      .map((c) => normalizeTitle(c.name)),
  );
  const same = (c: Subject) =>
    titles.has(normalizeTitle(c.name)) ||
    blocked.has(key(c.code)) ||
    slots.some(
      (slot) =>
        slot.includes(c.code) && slot.some((code) => blocked.has(key(code))),
    );
  if (!totals().some((r) => r.verified))
    throw new Error(
      "등록된 졸업 기준이 없어 자동 설계를 진행할 수 없습니다. 학적 설정을 확인하세요.",
    );
  if (
    ![1, 2, 4, 8].includes(opt.count) ||
    !(opt.limit >= 3 && opt.limit <= 24) ||
    !Number.isInteger(opt.start.year) ||
    opt.start.year < Math.max(d.profile.year, 1900) ||
    opt.start.year > 2195 ||
    !["1학기", "2학기"].includes(opt.start.term)
  )
    throw new Error("시작 학기와 최대 학점을 확인하세요.");
  if (
    [...d.courses, ...plan.semesters].some(
      (s) => termKey(s) >= termKey(opt.start),
    )
  )
    throw new Error("마지막 이수 내역과 유지할 계획 이후 학기를 선택하세요.");
  for (let i = 0; i < opt.count; i++) {
    const offset = i + Number(opt.start.term === "2학기");
    const s: Semester = {
      id: uid(),
      year: opt.start.year + Math.floor(offset / 2),
      term: offset % 2 ? "2학기" : "1학기",
      courses: [],
      limit: opt.limit,
      leave: false,
    };
    const previous = [...d.courses, ...planned(plan)];
    const terms = new Set(
      previous
        .filter((c) => c.term === "1학기" || c.term === "2학기")
        .map(termKey),
    ).size;
    const standing = Math.min(
      4,
      (d.profile.transfer || 1) + Math.floor(terms / 2),
    );
    const baseline = planned(plan);
    plan.semesters.push(s);
    const prior = new Set(
      previous
        .filter(
          (c) => c.accepted !== false && !["F", "NP", "W"].includes(c.grade),
        )
        .map((c) => key(c.code)),
    );
    // First-year students live on the 국제 campus for residential college.
    const schedule =
      opt.timetable &&
      scheduleFor(s.year, s.term, {
        ...opt.timetable,
        home: standing === 1 ? "국제" : undefined,
      });
    const locked = new Map<string, string>();
    if (i === 0 && last) {
      if (!schedule)
        throw new Error(
          "이미 담은 수업과 시간을 대조하려면 해당 학기의 편람 자료가 필요합니다.",
        );
      if (sum(last.courses) > s.limit)
        throw new Error("기존 과목의 학점이 한도를 초과합니다.");
      for (const c of last.courses) {
        if (c.meeting?.sourceTerm === schedule.sourceTerm)
          locked.set(c.code, c.meeting.section);
        if (
          !schedule.index
            .get(c.code)
            ?.some(
              (x) =>
                x.credits === c.credits &&
                (!locked.has(c.code) || x.section === locked.get(c.code)),
            )
        )
          throw new Error(
            c.name +
              " · 기존 과목의 분반을 확인할 수 없습니다. 편람과 캠퍼스, 피할 시간을 확인하세요.",
          );
      }
      const matches = arrange(last.courses, schedule, locked);
      if (!matches)
        throw new Error(
          "기존 과목끼리 시간이 겹칩니다. 다른 분반으로 변경하거나 과목을 옮겨 주세요.",
        );
      s.courses = last.courses.map((c, j) => {
        reasons[c.id] = "기존 계획 유지";
        blocked.add(key(c.code));
        titles.add(normalizeTitle(c.name));
        return { ...c, meeting: matches[j] };
      });
    }
    if (opt.timetable && !schedule) {
      const label = s.year + "년 " + s.term;
      if (opt.timetable.mode === "only")
        throw new Error(
          label +
            " 분반 자료가 없습니다. 해당 학기 편람을 가져오거나 설계 기간을 줄여 주세요.",
        );
      scheduleNotes.push(label + " · 편람 미확보로 개설·시간 미확인");
    }
    const basePool = schedule
      ? timetablePool(
          available,
          schedule,
          !cohort || (!!cohort.general && cohort.college !== "글로벌인재대학"),
        )
      : available;
    const pool = basePool.filter(
      (c) =>
        (program || !reference(c.code)?.review) &&
        (schedule || !c.offered?.length || c.offered.includes(s.term)),
    );
    if (program) pool.sort((a, b) => rank(b) - rank(a));
    // If the next term has the same year-level restrictions, share a small
    // pool of flexible introductory majors instead of exhausting it in one term.
    const spread = i + 1 < opt.count && terms % 2 === 0 && standing < 4;
    const flexible = pool.filter(
      (c) =>
        major(c) &&
        !same(c) &&
        (!c.yearLevel || c.yearLevel <= standing) &&
        c.offered?.length !== 1,
    );
    const softMajorLimit = spread ? Math.ceil(flexible.length / 2) : Infinity;
    for (;;) {
      const seen = new Set<string>();
      const current = totals();
      const weekNow =
        schedule && s.courses.length
          ? (addedCost(s.courses, schedule, locked)?.cost ?? 0)
          : 0;
      const heavyCount = s.courses.filter(
        (c) => c.meeting && heavy(c.meeting, c.credits),
      ).length;
      const open = openRequirements(current);
      if (!open.length) break;
      const used = sum(s.courses);
      const { majorCredits, liberalCredits } = creditMix(s.courses);
      const wantsLiberal = liberalCredits < target;
      const wantsBreadth = wantsLiberal && !s.courses.some(humanities);
      const shareMajors = s.courses.filter(major).length >= softMajorLimit;
      const room = electiveRoom(open);
      const takenAreas = new Set(
        current
          .find((r) => r.id === "areas")
          ?.courses.map((c) => (major(c) && rules.cross?.[c.code]) || c.area),
      );
      let best:
        | {
            row: ReturnType<typeof assign>;
            priority: number;
            score: number;
            why: string;
            meetings?: Meeting[];
            essential: boolean;
          }
        | undefined;
      for (const c of pool) {
        if (
          used + c.credits > opt.limit ||
          c.credits <= 0 ||
          s.courses.some((x) => x.code === c.code)
        )
          continue;
        if (c.category !== "채플" && same(c)) continue;
        if (c.yearLevel && c.yearLevel > standing) continue;
        // Sequence heuristic, not a formal prerequisite.
        const numbered = c.name.match(/^(.*)\(([2-4])\)/);
        if (numbered) {
          const earlier = (
            schedule ? [...available, ...pool] : available
          ).filter((x) =>
            x.name.startsWith(
              numbered[1] + "(" + (Number(numbered[2]) - 1) + ")",
            ),
          );
          if (
            (earlier.length || (schedule && liberal(c))) &&
            !earlier.some((x) => prior.has(x.code))
          )
            continue;
        }
        if (c.name.includes("(심화)")) continue;
        const row = assign(c, s);
        let weekDelta = 0;
        let meetings: Meeting[] | undefined;
        if (schedule) {
          // A short search ranks how well the course fits this week; fall
          // back to a plain feasibility search before giving up on it.
          const fit = addedCost([...s.courses, row], schedule, locked);
          meetings =
            fit?.meetings ?? arrange([...s.courses, row], schedule, locked);
          if (!meetings) continue;
          weekDelta = fit ? Math.max(0, fit.cost - weekNow) : 12;
        }
        if (meetings) row.meeting = meetings.at(-1);
        if (!program && warnings({ ...s, courses: [row] }, d, plan).length)
          continue;
        if (program) {
          // Equivalent gains within this group. The first eligible candidate has the best E5 score.
          const fixed =
            !!rules.cross?.[c.code] ||
            slots.some((group) => group.includes(c.code)) ||
            rules.requirements.some((r) => r.codes?.includes(c.code));
          const bucket = fixed
            ? c.code
            : [
                c.category,
                c.area,
                c.level >= 3000,
                c.credits,
                c.yearLevel,
                c.offered?.length,
              ].join("/");
          if (!fixed && avoid.has(c.code)) continue;
          if (seen.has(bucket)) continue;
          seen.add(bucket);
        }
        const after = evaluate(d.profile, d.courses, [
          ...baseline,
          ...s.courses,
          row,
        ]);
        const gains = open.filter((r) =>
          after.some((v) => v.id === r.id && v.current > r.current),
        );
        const meaningful = gains.filter(
          (r) => !["total", "upper"].includes(r.id),
        );
        if (!gains.length) continue;
        if (
          c.area === "언어와 표현" &&
          takenAreas.has(c.area) &&
          !meaningful.some((r) => r.missing.includes(c.code))
        )
          continue;
        if (
          program &&
          c.code.startsWith("UCR") &&
          !meaningful.some((r) => r.id === "rc")
        )
          continue;
        if (
          program &&
          c.category === "공통기초" &&
          !meaningful.some((r) => r.id !== "common") &&
          !c.code.startsWith("GLC")
        )
          continue;
        if (c.category === "채플" && !gains.some((r) => r.id === "chapel"))
          continue;
        const optionalLiberal =
          humanities(c) &&
          wantsLiberal &&
          room >= c.credits &&
          !meaningful.length &&
          !s.courses.some((x) => x.area === c.area);
        if (
          !program &&
          !optionalLiberal &&
          ["공통기초", "필수교양", "전공필수", "전공기초"].includes(
            c.category,
          ) &&
          !meaningful.some((r) => r.id !== "liberal" && r.id !== "common")
        )
          continue;
        if (
          !meaningful.length &&
          !optionalLiberal &&
          !["전공선택", "일반선택"].includes(c.category) &&
          !(program && c.category.startsWith("전공"))
        )
          continue;
        const direct = meaningful.some(
          (r) =>
            r.missing.includes(c.code) || (program && r.id === "specified"),
        );
        const essential =
          direct ||
          c.category === "채플" ||
          meaningful.some((r) =>
            ["lab", "math", "physics", "science", "rc"].includes(r.id),
          );
        const similarity = liberal(c) ? generalPref(c.code) : pref(c.code);
        // Set aside a major and a breadth course before ranking the rest by
        // degree progress and E5 preference. Never relax eligibility to hit a target.
        let priority = meaningful.length ? 1 : 0;
        if (essential || (major(c) && meaningful.length)) priority = 2;
        if (shareMajors && flexible.includes(c)) priority = 0;
        if (wantsLiberal && liberal(c)) priority = 3;
        if (wantsBreadth && humanities(c)) priority = 4;
        if (!majorCredits && major(c) && meaningful.length) priority = 5;
        if (direct && major(c) && c.offered?.length === 1 && !majorCredits)
          priority = 6;
        const score =
          (humanities(c) && !takenAreas.has(c.area) ? 35 : 0) +
          (program && c.code === "UCI2001" ? 40 : 0) +
          (program &&
          meaningful.some((r) =>
            ["areas", "technology", "writing", "religion"].includes(r.id),
          )
            ? 27
            : 0) +
          (program && c.category.startsWith("전공") && meaningful.length
            ? 38
            : 0) +
          (program && c.category === "채플" ? 60 : 0) +
          (essential ? 90 : 0) +
          (c.category === "전공기초" ? 24 : 0) +
          (c.category === "전공필수" ? 14 : 0) +
          (meaningful.length ? 40 : 0) +
          Number(gains.some((r) => r.id === "upper")) * 8 +
          similarity * 32 +
          tagBonus(tagsFor(d, c.code, row.meeting), videoInfo(c.code), opt.tagPreferences) +
          (c.offered?.length === 1 ? 2 : 0) -
          // Prefer courses that keep the week compact and humane, and avoid
          // stacking several long lab sections into one semester.
          weekDelta * 1.2 -
          (row.meeting && heavy(row.meeting, c.credits) ? heavyCount * 30 : 0);
        const specific = meaningful.at(-1) ?? gains.at(-1)!;
        const why = [
          c.category,
          c.area,
          optionalLiberal ? "남은 총학점 보충" : specific.title,
          (major(c) || liberal(c)) &&
          similarity > 0.17 &&
          (liberal(c) ? (opt.liberalInterests ?? opt.interests) : opt.interests)
            .length
            ? "관심 분야 연관"
            : null,
          tagReason(tagsFor(d, c.code, row.meeting), videoInfo(c.code), opt.tagPreferences) ||
            null,
          !schedule && !c.offered?.length ? "개설 확인 필요" : null,
        ]
          .filter(Boolean)
          .join(" · ");
        if (
          !best ||
          priority > best.priority ||
          (priority === best.priority && score > best.score)
        )
          best = { row, priority, score, why, meetings, essential };
      }
      if (!best) break;
      reasons[best.row.id] = best.why;
      if (!best.essential) optional.push(best.row.code);
      s.courses.push(best.row);
      best.meetings?.forEach((meeting, index) => {
        s.courses[index].meeting = meeting;
      });
      blocked.add(key(best.row.code));
      titles.add(normalizeTitle(best.row.name));
    }
    if (schedule && s.courses.length) {
      const weeks = bestArrangements(s.courses, schedule, locked, 3);
      if (weeks.length) {
        weeks[0].meetings.forEach((meeting, index) => {
          s.courses[index].meeting = meeting;
        });
        alternatives[s.id] = weeks;
      }
    }
    if (schedule) {
      // Remember required courses this term could have taken but for the
      // user's time preferences; report those still missing at the end.
      const label = s.year + "년 " + s.term;
      for (const r of openRequirements(totals()))
        for (const code of r.missing) {
          const c = available.find((x) => x.code === code);
          if (
            c &&
            schedule.excluded.has(code) &&
            !skippedByTime.has(code) &&
            !same(c) &&
            (!c.yearLevel || c.yearLevel <= standing)
          )
            skippedByTime.set(code, label + " · " + c.name);
        }
    }
    if (s.courses.length) chosen.push(s);
    else {
      plan.semesters.pop();
      if (schedule)
        scheduleNotes.push(
          s.year +
            "년 " +
            s.term +
            " · 편람 범위와 시간 조건에 맞는 추천 과목 없음",
        );
    }
    if (!openRequirements(totals()).length) break;
  }
  const results = totals();
  const review: Subject[] = [];
  // Topics without published credit values are reading suggestions only. Do not add
  // these to a saved semester or allow them to satisfy a degree requirement.
  if (program && !chosen.some((s) => s.courses.some((c) => c.meeting))) {
    const open = openRequirements(results);
    const areaRule = open.find((r) => r.id === "areas");
    const missing = new Set(open.flatMap((r) => r.missing));
    const eligibleAreas =
      rules.requirements.find((r) => r.id === "areas")?.areas ?? [];
    const remainingAreas = eligibleAreas.filter(
      (a) => !areaRule?.courses.some((c) => c.area === a) && areas.includes(a),
    );
    const list = history[2026].liberalCodes
      .map((code) => historicSubject(code, 2026))
      .filter(
        (c): c is Subject =>
          !!c &&
          c.credits < 0 &&
          !same(c) &&
          !available.some((x) => x.code === c.code) &&
          !c.name.includes("(2)") &&
          !/DENTISTRY|MEDICINE/.test(c.name),
      )
      .sort(
        (a, b) =>
          Number(missing.has(b.code)) - Number(missing.has(a.code)) ||
          pref(b.code) - pref(a.code),
      );
    let count = areaRule
      ? Math.max(0, areaRule.required - areaRule.current)
      : 0;
    for (const c of list) {
      if (
        !missing.has(c.code) &&
        (!count ||
          !c.area ||
          !remainingAreas.includes(c.area) ||
          review.some((x) => x.area === c.area))
      )
        continue;
      if (c.area && remainingAreas.includes(c.area) && count) count--;
      review.push(c);
      if (review.length === 6) break;
    }
  }
  const stillMissing = new Set(
    openRequirements(results).flatMap((r) => r.missing),
  );
  for (const code of skippedByTime.keys())
    if (!stillMissing.has(code)) skippedByTime.delete(code);
  if (skippedByTime.size)
    scheduleNotes.push(
      "선택한 시간 조건 때문에 제외한 필수 과목 · " +
        [...skippedByTime.values()].slice(0, 4).join(", ") +
        (skippedByTime.size > 4
          ? " 외 " + (skippedByTime.size - 4) + "개"
          : ""),
    );
  return {
    plan,
    chosen,
    reasons,
    results,
    review,
    scheduleNotes,
    alternatives,
    optional,
  };
}
const labels = ["추천 시안", "다른 과목 시안", "세 번째 시안"];
/**
 * Up to three whole-plan drafts. The first follows the settings as given; each
 * later one leaves out the optional courses (electives and 교양 that no rule
 * names) of the drafts before it, so required courses stay and the rest of
 * the mix changes. Drafts with the same courses as an earlier one are dropped.
 */
export function designDrafts(d: Data, opt: Options, extra: DesignExtra = {}) {
  const drafts: (Design & { label: string; changed: number })[] = [];
  const avoid = new Set<string>();
  const codes = (x: Design) =>
    new Set(planned({ ...x.plan, semesters: x.chosen }).map((c) => c.code));
  for (let n = 0; n < 3; n++) {
    let next: Design;
    try {
      next = design(d, opt, { ...extra, avoid: new Set(avoid) });
    } catch (e) {
      if (!n) throw e;
      break;
    }
    if (!next.chosen.length) break;
    const mine = codes(next);
    if (
      drafts.some((x) => {
        const other = codes(x);
        return other.size === mine.size && [...mine].every((c) => other.has(c));
      })
    )
      break;
    const first = drafts[0] ? codes(drafts[0]) : mine;
    next.plan.name += n ? " · " + labels[n] : "";
    drafts.push({
      ...next,
      label: labels[n],
      changed: [...mine].filter((c) => !first.has(c)).length,
    });
    for (const c of next.optional) avoid.add(c);
    if (!next.optional.length) break;
  }
  return drafts;
}
export type Draft = ReturnType<typeof designDrafts>[number];
export function generate(d: Data) {
  return design(d, {
    start: firstTerm(d, false),
    count: 1,
    limit: 15,
    interests: [],
    useGrades: false,
    extend: false,
  }).plan;
}
export type Design = ReturnType<typeof design>;
