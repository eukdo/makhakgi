import {
  defaultSchool,
  rulesFor,
  schoolOf,
  schools as registry,
} from "./schools";
import { forProgram } from "./major-scope";
import { catalog } from "./catalog";
import { termKey, type Course, type Profile, type Result } from "./types";

type Scale = Profile["scale"];
type Filter = {
  prefixes?: string[];
  codes?: string[];
  names?: string[];
  grades?: string[];
  categories?: string[];
  levels?: number[];
  areas?: string[];
  any?: Filter[];
};
type Requirement = Filter &
  Pick<
    Result,
    "title" | "id" | "unit" | "required" | "description" | "verified"
  > & {
    slots?: string[][];
    all?: string[];
    minCourses?: number;
    minAreas?: number;
    onePerArea?: boolean;
    transfer?: Record<string, number | undefined>;
  };
export interface RuleSet {
  cross?: Record<string, string>;
  majorPrefixes?: string[];
  profile: Omit<Profile, "scale" | "transfer">;
  revision: string;
  source: string;
  sources: string[];
  equivalents: Record<string, string>;
  areaAliases: Record<string, string>;
  gradePolicy: {
    source: string;
    limit: number;
    cap: number;
    replace: string;
    repeatable: string[];
    repeatNames: string[];
  };
  requirements: Requirement[];
}
/** 기본 학교의 재수강·대체 과목 정책. 학과별 요건은 각 학교의 rules가 만든다. */
export const basePolicy: Pick<
  RuleSet,
  "gradePolicy" | "equivalents" | "areaAliases"
> = defaultSchool.policy;
/** 학적 화면에서 고를 수 있는 학교 이름. */
export const schools = registry.map((s) => s.name);
/** 학적의 학교 정책. 등록되지 않은 학교는 기본 정책으로 참고치만 낸다. */
export const policyFor = (profile: Pick<Profile, "school">) =>
  schoolOf(profile)?.policy ?? basePolicy;
const subjects = new Map(catalog.map((c) => [c.code, c]));
const compact = (s: string) => s.replace(/\s/g, "");
type Policy = Pick<RuleSet, "gradePolicy" | "equivalents">;
const codeOf = (c: Course, rules: Policy) => {
  const raw = compact(c.code)
    .toUpperCase()
    .replace(/^([A-Z]{2,5})-?(\d{4})(?:[-.]\d{1,3}){0,2}$/, "$1$2");
  return Object.hasOwn(rules.equivalents, raw) ? rules.equivalents[raw] : raw;
};
const sum = (rows: Course[]) =>
  Math.round(10 * rows.reduce((n, c) => n + c.credits, 0)) / 10;
const fail = (c: Course) => ["F", "NP"].includes(c.grade);
const graduated = (c: Course) =>
  c.accepted !== false &&
  (["P", "인정"].includes(c.grade) || (numeric(c) && !fail(c)));
const numeric = (c: Course) => /^(?:[ABCD][0+-]?|F)$/.test(c.grade);
const points = (c: Course, scale: Scale) => {
  const { grade: g } = c;
  if (g === "F") return 0;
  return (
    4 -
    "ABCD".indexOf(g[0]) +
    (g[1] === "+" ? (scale === 4.3 ? 0.3 : 0.5) : g[1] === "-" ? -0.3 : 0)
  );
};

// Only the final attempt of an ordinary course earns credit. Previous failures
// that remain on a transcript contribute to GPA separately, never to credits.
function ledger(input: Course[], rules: Policy, scale: Scale = 4.3) {
  const policy = rules.gradePolicy;
  const latest = new Map<string, Course>();
  const retained: Course[] = [];
  const capped = new Set<Course>();
  const usedRetakes: Course[] = [];
  const rows = input
    .filter(
      (c) => c.accepted !== false && c.grade !== "이수 중" && c.grade !== "W",
    )
    .sort((a, b) => termKey(a) - termKey(b));
  for (const row of rows) {
    const code = codeOf(row, rules);
    const repeated =
      policy.repeatable.includes(code) ||
      policy.repeatNames.includes(compact(row.name)) ||
      row.category === "채플";
    const key =
      (code || "name:" + compact(row.name)) +
      (repeated ? "/" + termKey(row) : "");
    const prior = latest.get(key);
    if (prior && termKey(row) === termKey(prior) && !row.retake) continue;
    if (!repeated && (prior || row.retake)) {
      capped.add(row);
      const consumes = !(prior && fail(prior) && row.retake === false);
      if (consumes) usedRetakes.push(row);
      if (
        prior &&
        prior.grade === "F" &&
        (!consumes || usedRetakes.length > policy.limit)
      )
        retained.push(prior);
      if (
        policy.replace === "best" &&
        prior &&
        numeric(prior) &&
        numeric(row)
      ) {
        const earlier = Math.min(
          points(prior, scale),
          capped.has(prior) ? policy.cap : scale,
        );
        if (earlier >= Math.min(points(row, scale), policy.cap)) continue;
      }
    }
    latest.set(key, row);
  }
  const attempts = Array.from(latest.values());
  return {
    attempts,
    passed: attempts.filter(graduated),
    retained,
    capped,
    usedRetakes,
  };
}
/** Share the same effective attempts across graduation and advising. */
export function effectiveCourses(profile: Profile, courses: Course[]) {
  const rules = policyFor(profile);
  const { attempts, passed } = ledger(courses, rules, profile.scale);
  return { attempts, passed, code: (row: Course) => codeOf(row, rules) };
}

export function retakeBalance(courses: Course[], rules: Policy = basePolicy) {
  const { usedRetakes } = ledger(courses, rules);
  const limit = rules.gradePolicy.limit;
  return {
    history: usedRetakes,
    remaining: Math.max(0, limit - usedRetakes.length),
    limit,
  };
}
export function earned(courses: Course[], rules: Policy = basePolicy) {
  return sum(ledger(courses, rules).passed);
}
function score(
  courses: Course[],
  scale: Scale,
  majorOnly: boolean,
  rules: Policy,
) {
  const { attempts, retained, capped } = ledger(courses, rules, scale);
  const graded = attempts
    .concat(retained)
    .filter((c) => numeric(c) && (!majorOnly || c.category.startsWith("전공")));
  const weighted = graded.reduce(
    (acc, c) =>
      acc +
      c.credits *
        Math.min(
          points(c, scale),
          capped.has(c) ? rules.gradePolicy.cap : scale,
        ),
    0,
  );
  return { weighted: Math.round(weighted * 100) / 100, credits: sum(graded) };
}
export function gpa(
  courses: Course[],
  scale: Scale,
  majorOnly = false,
  rules: Policy = basePolicy,
) {
  const { weighted, credits } = score(courses, scale, majorOnly, rules);
  return credits ? weighted / credits : 0;
}
export function needed(
  courses: Course[],
  scale: Scale,
  target: number,
  remainingCredits: number,
  rules: Policy = basePolicy,
) {
  const { weighted, credits } = score(courses, scale, false, rules);
  if (remainingCredits <= 0)
    return target * credits <= weighted + 1e-8 && (credits || !target)
      ? 0
      : Infinity;
  return Math.max(
    0,
    Math.round((target * (credits + remainingCredits) - weighted) * 1e8) /
      1e8 /
      remainingCredits,
  );
}

function areaOf(c: Course, rules: RuleSet) {
  const area = compact(c.area ?? subjects.get(codeOf(c, rules))?.area ?? "");
  return Object.hasOwn(rules.areaAliases, area)
    ? compact(rules.areaAliases[area])
    : area;
}
function match(f: Filter, c: Course, rules: RuleSet): boolean {
  return (
    (!f.prefixes || f.prefixes.some((prefix) => c.code.startsWith(prefix))) &&
    (!f.codes || f.codes.includes(codeOf(c, rules))) &&
    (!f.names || f.names.includes(compact(c.name))) &&
    (!f.categories || f.categories.includes(c.category)) &&
    (!f.grades || f.grades.includes(c.grade)) &&
    (!f.areas || f.areas.some((a) => compact(a) === areaOf(c, rules))) &&
    (!f.levels || f.levels.includes(Math.floor(c.level / 1000) * 1000)) &&
    (!f.any || f.any.some((option) => match(option, c, rules)))
  );
}

type Measure = Pick<Result, "current" | "required" | "courses" | "missing"> & {
  met: boolean;
};
function measure(rules: RuleSet, profile: Profile, rows: Course[]) {
  const cache = new Map<string, Measure>();
  const cross = new Map<Course, string>();
  if (rules.cross)
    for (const c of rows) {
      const area = rules.cross[codeOf(c, rules)];
      if (
        typeof area === "string" &&
        c.category.startsWith("전공") &&
        c.credits === 3 &&
        cross.size < 2
      )
        cross.set(c, area);
    }
  const measureOne = (id: string): Measure => {
    const cached = cache.get(id);
    if (cached) return cached;
    const rule = rules.requirements.find((r) => r.id === id);
    if (!rule) throw Error("Unknown requirement " + id);
    const required = rule.transfer?.[profile.transfer ?? 0] ?? rule.required;
    let courses: Course[] = [];
    let missing: string[] = [];
    let current = 0;
    let met = true;
    if (rule.all) {
      const parts = rule.all.map(measureOne);
      courses = [...new Set(parts.flatMap((p) => p.courses))];
      current = Math.min(
        sum(courses),
        parts.reduce((n, p) => n + Math.min(p.required, p.current), 0),
      );
      missing = parts.flatMap((p) => p.missing);
      met = parts.every((p) => p.met);
    } else {
      if (!rule.verified && required === 0) {
        const unknown = {
          current: 0,
          required: 0,
          missing: [],
          courses: [],
          met: false,
        };
        cache.set(id, unknown);
        return unknown;
      }
      const general =
        cross.size > 0 &&
        ["liberal", "areas", "technology", "humanities"].includes(id);
      const eligible = rows
        .filter((c) => {
          if (
            id === "major" &&
            rules.majorPrefixes &&
            !rules.majorPrefixes.includes(codeOf(c, rules).slice(0, 3))
          )
            return false;
          return match(
            rule,
            general && cross.has(c)
              ? { ...c, category: "필수교양", area: cross.get(c) }
              : c,
            rules,
          );
        })
        .sort((a, b) => b.credits - a.credits);
      const threshold = rule.minCourses ?? rule.slots?.length ?? 0;
      if (rule.slots) {
        for (const choices of rule.slots) {
          const course = eligible.find(
            (c) => choices.includes(codeOf(c, rules)) && !courses.includes(c),
          );
          if (course) courses.push(course);
          else missing.push(choices[0]);
        }
        if (courses.length >= threshold || threshold < rule.slots.length)
          missing = [];
      } else courses = eligible;
      if (rule.onePerArea || rule.unit === "회") {
        const distinct = new Set<string | number>();
        courses = courses.filter((c) => {
          const key = rule.onePerArea ? areaOf(c, rules) : termKey(c);
          if (distinct.has(key)) return false;
          distinct.add(key);
          return true;
        });
      }
      const areaCount = new Set(
        courses
          .map((c) =>
            general && cross.has(c) ? cross.get(c) : areaOf(c, rules),
          )
          .filter(Boolean),
      ).size;
      current =
        rule.unit === "학점"
          ? sum(courses)
          : rule.unit === "영역"
            ? areaCount
            : courses.length;
      met = courses.length >= threshold && areaCount >= (rule.minAreas ?? 0);
      if (!current && required && rule.codes?.length === 1)
        missing = rule.codes;
    }
    if (!required && rule.verified) {
      current = 0;
      courses = [];
      missing = [];
    }
    const result = {
      current,
      required,
      courses,
      missing,
      met: met && current >= required,
    };
    cache.set(id, result);
    return result;
  };
  return measureOne;
}

function matches(profile: Profile, rules: RuleSet) {
  const p = rules.profile;
  return (
    p.school === profile.school &&
    p.department === profile.department &&
    p.year === profile.year &&
    p.track === profile.track
  );
}
export const hasCurriculum = (profile: Profile) => !!rulesFor(profile);
export function evaluate(
  profile: Profile,
  courses: Course[],
  planned?: Course[],
  sets?: RuleSet[],
): Result[] {
  // 학적의 학교가 학번·학과별 규칙을 만든다. sets는 테스트용 직접 지정 규칙이다.
  const rules = sets
    ? sets.find((s) => matches(profile, s))
    : rulesFor(profile);
  // 학과를 바꾼 뒤 남은 이전 학과 전공 과목은 현재 학과 전공으로 세지 않는다.
  const originals = new Map<Course, Course>();
  if (rules && !sets) {
    // 교차인정 한도는 이수한 과목과 계획한 과목을 합쳐 이수 순서대로 센다.
    const rows = courses.concat(planned ?? []);
    const scoped = forProgram(profile, rows).map((c, i) => {
      if (c !== rows[i]) originals.set(c, rows[i]);
      return c;
    });
    courses = scoped.slice(0, courses.length);
    if (planned) planned = scoped.slice(courses.length);
  }
  // Simulate successful completion without displaying an invented grade as evidence.
  const projectedPass = (c: Course) => {
    if (c.grade !== "이수 중") return c;
    const projected = { ...c, grade: "P" };
    originals.set(projected, originals.get(c) ?? c);
    return projected;
  };
  const original = (c: Course) => originals.get(c) ?? c;
  if (!rules) {
    const passed = ledger(
      planned ? courses.concat(planned).map(projectedPass) : courses,
      policyFor(profile),
    ).passed;
    return [
      {
        id: "total",
        title: "총 이수 학점",
        current: sum(passed),
        required: 0,
        unit: "학점",
        courses: passed.map(original),
        missing: [],
        status: "확인 필요",
        description:
          "선택한 학번·학과·전공 유형의 공식 기준이 등록되지 않았습니다. 취득 학점은 참고치입니다.",
        source: "학과 기준 미등록",
        verified: false,
      },
    ];
  }
  const completed = ledger(courses, rules);
  const now = measure(rules, profile, completed.passed);
  const active = courses.some((c) => c.grade === "이수 중")
    ? measure(rules, profile, ledger(courses.map(projectedPass), rules).passed)
    : now;
  const future = planned?.length
    ? measure(
        rules,
        profile,
        ledger(courses.concat(planned).map(projectedPass), rules).passed,
      )
    : active;
  return rules.requirements.map((r) => {
    const before = now(r.id);
    const after = planned ? future(r.id) : before;
    const underway = active(r.id);
    const status = !r.verified
      ? "확인 필요"
      : !after.required
        ? "해당 없음"
        : after.met
          ? before.met
            ? "충족"
            : "계획 반영 시 충족"
          : underway.current > before.current
            ? "이수 중"
            : "미충족";
    return {
      id: r.id,
      title: r.title,
      unit: r.unit,
      verified: r.verified,
      current: after.current,
      required: after.required,
      courses: after.courses.map(original),
      missing: after.missing,
      status,
      description: r.description,
      sources: rules.sources,
      source:
        rules.source + " · " + rules.profile.year + "학번 · " + rules.revision,
    };
  });
}
