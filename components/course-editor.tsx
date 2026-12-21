import { needsConfirmation } from "@/lib/history";
import { Fragment, useMemo, useState, type KeyboardEvent } from "react";
import { searchSubjects, type Hit } from "@/lib/subject-search";
import { Plus, Trash2 } from "lucide-react";
import {
  grades,
  categories,
  seasons,
  uid,
  termKey,
  type Course,
  type Profile,
} from "@/lib/types";
import { evaluate } from "@/lib/engine";
import { examplesFor } from "@/lib/program-courses";
import {
  byTitle,
  historicSubject,
  areaFor,
  suggestedCategory,
} from "@/lib/history";
import { type Subject } from "@/lib/types";
import { areas, sameName } from "@/lib/catalog";
import { normalCode, keyOf, validCourse, type Entry } from "@/lib/import";
import { consolidate, type ImportInfo } from "@/lib/import-batch";
import { CourseSection } from "./SectionSelect";
import { majorNote } from "@/lib/major-scope";
import { Modal } from "./ui";

type Props = {
  profile: Profile;
  catalog: Subject[];
  courses: Course[];
  initial: Entry[];
  info?: ImportInfo;
  mode: "add" | "edit" | "bulk" | "review";
  close: () => void;
  commit: (rows: Course[]) => void;
  scale: number;
};
export function blank(previous?: Course): Entry {
  const today = new Date();
  return {
    course: {
      id: uid(),
      name: "",
      code: "",
      category: "일반선택",
      year: previous?.year || today.getFullYear(),
      term: previous?.term || (today.getMonth() < 7 ? "1학기" : "2학기"),
      level: 0,
      credits: 3,
      grade: "",
      accepted: true,
      retake: false,
    },
    notes: [],
  };
}
const columns = [
  "학정번호",
  "과목명",
  "성적",
  "학점",
  "이수 구분",
  "수강 연도",
  "학기",
  "과목 단위",
  "교양 영역",
  "재수강",
  "인정",
];
const options = (values: readonly string[]) =>
  values.map((v) => <option key={v}>{v}</option>);
const unit = (n: number) => Math.floor(n / 1000) * 1000;
export default function Editor({
  profile,
  catalog,
  initial,
  info,
  courses,
  mode,
  close,
  commit,
  scale,
}: Props) {
  const [rows, setRows] = useState(initial);
  const example = useMemo(() => examplesFor(profile).code, [profile]);
  const [lookup, search] = useState<{
    id: string;
    field: string;
    value: string;
    year: number;
  }>();
  const [cursor, move] = useState(-1);
  const [limit, show] = useState(8);
  const hits = useMemo(
    () =>
      lookup
        ? searchSubjects(
            lookup.field === "code" ? normalCode(lookup.value) : lookup.value,
            lookup.year,
            catalog,
          )
        : [],
    [lookup, catalog],
  );
  const [expanded, expand] = useState<Set<string>>(() => new Set());
  const [scope, setScope] = useState("all");
  const [extraSkipped, skip] = useState(0);
  const [replacing, replace] = useState<Record<string, string>>({});
  const [issuesOnly, filter] = useState(false);
  const [blockedOnly, blockFilter] = useState<false | Set<string>>(false);
  const [expected, setExpected] = useState("");
  const rewrite = (id: string, previous: string) => {
    replace((old) => ({ ...old, [id]: previous }));
    setChecked(false);
  };
  const remove = (id: string) => {
    setRows((rs) => rs.filter((r) => r.course.id !== id));
    setChecked(false);
  };
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState(false);
  const review = mode === "review";
  const multi = review || mode === "bulk" || rows.length > 1;
  const target = (c: Course) =>
    review
      ? (courses.find(
          (old) => old.id === replacing[c.id] && keyOf(old) === keyOf(c),
        )?.id ?? c.id)
      : c.id;
  const changed = new Set(rows.map((r) => target(r.course)));
  const rest = courses.filter((c) => !changed.has(c.id));
  const all = [...rest, ...rows.map((r) => r.course)];
  const seen = new Map(rest.map((c) => [keyOf(c), c]));
  const duplicates = new Map<string, Course>();
  const problems = rows.map(({ course: c }) => {
    const duplicate =
      c.year && c.term && c.code ? seen.get(keyOf(c)) : undefined;
    if (duplicate) duplicates.set(c.id, duplicate);
    else seen.set(keyOf(c), c);
    return duplicate
      ? "같은 학기 중복"
      : !validCourse(c, scale)
        ? [
            !c.code && "학정번호",
            !c.name.trim() && "과목명",
            (!c.year || c.year < 1900 || c.year > 2200) && "연도",
            !c.term && "학기",
            (!c.grade || (scale === 4.5 && c.grade.endsWith("-"))) && "성적",
            (c.credits < 0 ||
              c.credits > 30 ||
              !Number.isInteger(c.credits * 10)) &&
              "학점",
          ]
            .filter(Boolean)
            .join(" · ") || "입력 확인"
        : "";
  });
  const valid = rows.length > 0 && !problems.some(Boolean);
  const sources = [...new Set(rows.map((r) => r.source).filter(Boolean))];
  const inScope = (r: Entry) => scope === "all" || String(r.source) === scope;
  const isRepeat = (c: Course) =>
    !!c.code &&
    c.category !== "채플" &&
    !c.retake &&
    all.some(
      (old) =>
        old.id !== c.id &&
        normalCode(old.code) === normalCode(c.code) &&
        old.accepted !== false &&
        old.grade !== "W" &&
        termKey(old) < termKey(c),
    );
  const notesFor = ({ course: c, notes }: Entry) =>
    notes.filter((n) => {
      if (n === "학기") return !c.year || !c.term;
      if (n === "성적") return !c.grade;
      if (n === "학정번호 확인" || n === "동명 과목") return !c.code;
      if (n === "수강철회 · 제외") return c.grade === "W";
      return true;
    });
  const issue = (r: Entry, i: number) =>
    Boolean(
      problems[i] ||
      notesFor(r).length ||
      isRepeat(r.course) ||
      target(r.course) !== r.course.id,
    );
  const identical = duplicates.size
    ? consolidate(rows, rest, scale)
    : undefined;
  const flagged = rows.map(issue);
  const blocked = problems.filter(Boolean).length;
  const needReview = flagged.filter((v, i) => v && !problems[i]).length;
  const inView = (r: Entry, i: number) =>
    inScope(r) &&
    (blockedOnly ? blockedOnly.has(r.course.id) : !issuesOnly || flagged[i]);
  const total =
    review && valid
      ? evaluate(profile, all).find((r) => r.id === "total")?.current
      : undefined;
  const entered = expected.trim() !== "";
  const difference =
    total !== undefined && entered && /^\d{1,3}(?:\.\d)?$/.test(expected)
      ? Math.round((total - Number(expected)) * 10) / 10
      : undefined;
  const summary = new Map<string, number>();
  for (const { course: c } of rows) {
    const label = c.year && c.term ? c.year + "년 " + c.term : "학기 미확인";
    summary.set(label, (summary.get(label) ?? 0) + 1);
  }
  const merge = (prev: Course, patch: Partial<Course>): Course => {
    const next = { ...prev, ...patch };
    const changed =
      next.year !== prev.year ||
      next.term !== prev.term ||
      normalCode(next.code) !== normalCode(prev.code);
    return changed && !("meeting" in patch)
      ? { ...next, meeting: undefined }
      : next;
  };
  const update = (id: string, patch: Partial<Course>) => {
    setChecked(false);
    setRows((old) =>
      old.map((r) =>
        id === r.course.id ? { ...r, course: merge(r.course, patch) } : r,
      ),
    );
  };
  const apply = (patch: Partial<Course>) => {
    setChecked(false);
    setRows((rs) =>
      rs.map((r, i) =>
        inView(r, i) ? { ...r, course: merge(r.course, patch) } : r,
      ),
    );
  };
  const availableGrades = grades.filter(
    (g) => scale === 4.3 || !g.endsWith("-"),
  );
  const title = review
    ? "가져오기 검토"
    : mode === "edit"
      ? "과목 수정"
      : mode === "bulk"
        ? "일괄 수정"
        : "과목 추가";
  return (
    <Modal title={title} close={close} wide={multi}>
      <div className="stack cr-editor">
        {review && (
          <div className="cr-overview">
            <div className="split wrap">
              <strong>
                {info?.files ? "파일 " + info.files + "개 · " : ""}검토할 과목{" "}
                {rows.length}개
              </strong>
              <span className="muted">
                중복 {(info?.skipped ?? 0) + extraSkipped}개 건너뜀
              </span>
            </div>
            <div className="row wrap cr-periods">
              {[...summary].map(([label, n]) => (
                <span key={label}>
                  {label} · {n}개
                </span>
              ))}
            </div>
            <div className="cr-balance">
              <div className="split wrap">
                <strong>
                  저장 후 누적 취득학점 ·{" "}
                  {total === undefined ? "계산 대기" : total + "학점"}
                </strong>
                <label className="row">
                  원본 누적 취득학점
                  <input
                    type="number"
                    min="0"
                    max="999.9"
                    step="0.1"
                    placeholder="선택"
                    value={expected}
                    onChange={(e) => {
                      setExpected(e.target.value);
                      setChecked(false);
                    }}
                  />
                </label>
              </div>
              <small
                role="status"
                className={
                  difference === 0 ? "ok" : entered ? "warning" : "muted"
                }
              >
                {total === undefined
                  ? "필수 항목과 중복을 정리하면 전체 누적 학점을 계산합니다."
                  : !entered
                    ? "성적표의 누적 취득학점을 입력하면 합산 결과와 비교합니다."
                    : difference === undefined
                      ? "원본 학점은 0~999.9 사이로 소수 첫째 자리까지 입력하세요."
                      : difference === 0
                        ? "원본과 누적 취득학점이 일치합니다."
                        : "원본보다 " +
                          Math.abs(difference) +
                          "학점 " +
                          (difference < 0 ? "적습니다." : "많습니다.") +
                          " 누락·중복·재수강·인정 여부를 확인하세요."}
              </small>
            </div>
            {!!info?.failures.length && (
              <p className="cr-issue" role="alert">
                {info.failures.join("\n")}
                {"\n"}나머지 파일에서 읽은 과목은 저장할 수 있습니다.
              </p>
            )}
            <small className="muted">
              학기별 과목 수를 원본과 비교하고, 빠진 과목은 행을 추가하세요.
            </small>
            <div className="row wrap cr-scope">
              <span>전체 기준 · 확인 권장 {needReview}개</span>
              {(blocked > 0 || blockedOnly) && (
                <button
                  className="btn cr-blocked"
                  aria-pressed={!!blockedOnly}
                  onClick={() => {
                    blockFilter(
                      blockedOnly
                        ? false
                        : new Set(
                            rows
                              .filter((_, i) => problems[i])
                              .map((r) => r.course.id),
                          ),
                    );
                    filter(false);
                    setScope("all");
                  }}
                >
                  {blockedOnly
                    ? "전체 행 보기"
                    : "수정 필수 " + blocked + "개 보기"}
                </button>
              )}
              {(info?.files ?? 0) > 1 && (
                <select
                  aria-label="검토할 파일"
                  value={scope}
                  onChange={(e) => {
                    blockFilter(false);
                    setScope(e.target.value);
                  }}
                >
                  <option value="all">전체 파일</option>
                  {Array.from({ length: info!.files }, (_, i) => (
                    <option
                      key={i}
                      value={i + 1}
                      disabled={!sources.includes(i + 1)}
                    >
                      파일 {i + 1} ·{" "}
                      {rows.filter((x) => x.source === i + 1).length}개
                    </option>
                  ))}
                </select>
              )}
              <label className="row">
                <input
                  type="checkbox"
                  checked={issuesOnly}
                  onChange={(e) => {
                    blockFilter(false);
                    filter(e.target.checked);
                  }}
                />
                확인 필요한 행만 보기
              </label>
              {!!identical?.skipped && (
                <button
                  className="btn"
                  onClick={() => {
                    const result = identical;
                    skip((n) => n + result.skipped);
                    setRows(result.rows);
                    setChecked(false);
                    setScope("all");
                  }}
                >
                  일치하는 중복 {identical.skipped}개 정리
                </button>
              )}
            </div>
          </div>
        )}
        {!multi && (
          <p className="muted">
            학정번호나 과목명 일부로 검색하세요. 선택한 수강 연도 정보를 우선합니다.
          </p>
        )}
        {multi && (
          <div className="row cr-wrap">
            <strong>
              {review
                ? "표시된 " + rows.filter(inView).length + "개에 적용"
                : "전체 행에 적용"}
            </strong>
            <select
              aria-label="이수 구분 일괄 변경"
              value=""
              onChange={(e) => apply({ category: e.target.value })}
            >
              <option disabled value="">
                이수 구분
              </option>
              {options(categories)}
            </select>
            <select
              aria-label="성적 일괄 변경"
              value=""
              onChange={(e) => apply({ grade: e.target.value })}
            >
              <option disabled value="">
                성적
              </option>
              {options(availableGrades)}
            </select>
            <select
              aria-label="학기 일괄 변경"
              value=""
              onChange={(e) => apply({ term: e.target.value })}
            >
              <option disabled value="">
                학기
              </option>
              {options(seasons)}
            </select>
            <select
              aria-label="연도 일괄 변경"
              value=""
              onChange={(e) => apply({ year: Number(e.target.value) })}
            >
              <option disabled value="">
                연도
              </option>
              {options(
                Array.from({ length: 31 }, (_, i) =>
                  String(new Date().getFullYear() + 2 - i),
                ),
              )}
            </select>
            <select
              aria-label="인정 일괄 변경"
              value=""
              onChange={(e) => apply({ accepted: e.target.value === "인정" })}
            >
              <option disabled value="">
                인정 여부
              </option>
              {options(["인정", "제외"])}
            </select>
          </div>
        )}
        <div className={multi ? "cr-sheet" : ""}>
          {multi && (
            <div className="cr-grid cr-colnames">
              <span>상태</span>
              {columns.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
          )}
          {review && !rows.some(inView) && (
            <p className="cr-none">
              표시할 과목이 없습니다.{" "}
              <button
                className="cr-template"
                onClick={() => {
                  filter(false);
                  blockFilter(false);
                  setScope("all");
                }}
              >
                전체 보기
              </button>
            </p>
          )}
          {rows.map(({ course: c, source }, i) => {
            if (!inView(rows[i], i)) return null;
            const notes = notesFor(rows[i]);
            const prior = duplicates.get(c.id);
            const original = courses.find((old) => old.id === prior?.id);
            const replaced = target(c) !== c.id;
            const change = (patch: Partial<Course>) => update(c.id, patch);
            const candidates = (title: string) => {
              if (c.year >= 2027)
                return searchSubjects(title, c.year, catalog)
                  .filter(hit => sameName(hit.c, title)).map(hit => hit.c.code);
              const ids = byTitle(title, c.year);
              return ids.length
                ? ids
                : catalog.filter((x) => sameName(x, title)).map((x) => x.code);
            };
            const choices = !c.code && c.name ? candidates(c.name) : [];
            const match = (v: string, isCode: boolean) => {
              const codes = isCode ? [normalCode(v)] : candidates(v);
              const code =
                codes.length === 1 &&
                (isCode || !needsConfirmation(v, c.year, codes[0]))
                  ? codes[0]
                  : codes.includes(c.code)
                    ? c.code
                    : "";
              const known = catalog.find((row) => row.code === code);
              const subject = c.year >= 2027
                ? code && searchSubjects(code, c.year, catalog).find(hit => hit.c.code === code)?.c
                : historicSubject(code, c.year) ?? known;
              if (!subject) {
                if (isCode)
                  change({
                    code: v.toUpperCase(),
                    level: Number(v.match(/\d/)?.[0] ?? 0) * 1000,
                  });
                else
                  change({
                    name: v,
                    ...(!c.code
                      ? {
                          area: areaFor(v, c.year, ""),
                          category: suggestedCategory(v, c.year, ""),
                        }
                      : {}),
                  });
                return;
              }
              const preserve =
                isCode &&
                (review || (!!c.name && candidates(c.name).includes(code)));
              const name =
                preserve && c.name ? c.name : isCode ? subject.name : v;
              const category =
                known && known.category !== "미분류"
                  ? known.category
                  : suggestedCategory(name, c.year, code);
              change({
                department: undefined,
                offered: undefined,
                yearLevel: undefined,
                prereqs: undefined,
                ...known,
                name,
                code,
                level: subject.level,
                area:
                  preserve && c.area
                    ? c.area
                    : (known?.area ?? areaFor(name, c.year, code)),
                credits:
                  preserve && c.credits >= 0
                    ? c.credits
                    : c.year < 2027 && subject.credits < 0
                      ? (known?.credits ?? -1)
                      : subject.credits,
                category:
                  preserve && c.category && c.category !== "미분류"
                    ? c.category
                    : category,
              });
            };
            const repeat = isRepeat(c);
            const visible =
              lookup?.id === c.id &&
              !(
                hits.length === 1 &&
                lookup.field === "code" &&
                hits[0].c.code === c.code &&
                c.name === hits[0].c.name &&
                lookup.year === hits[0].year
              );
            const pick = ({ c: item }: Hit) => {
              // Keep the student's semester, grade and review edits.
              const preserve = review && (!c.code || c.code === item.code);
              change({
                department: undefined,
                offered: undefined,
                yearLevel: undefined,
                prereqs: undefined,
                ...item,
                credits: preserve && c.credits >= 0 ? c.credits : item.credits,
                category:
                  preserve && c.category && c.category !== "미분류"
                    ? c.category
                    : item.category,
                area: preserve && c.area ? c.area : item.area,
              });
              search(undefined);
            };
            const inputProps = (field: "code" | "name") => {
              const active = !!(visible && lookup?.field === field);
              const find = (value: string) => {
                search(
                  value.trim()
                    ? { id: c.id, year: c.year, value, field }
                    : undefined,
                );
                move(-1);
                show(8);
              };
              return {
                role: "combobox",
                autoComplete: "off",
                "aria-autocomplete": "list" as const,
                "aria-expanded": active && !!hits.length,
                "aria-controls":
                  active && hits.length ? "subject-hits" : undefined,
                "aria-activedescendant":
                  active && cursor >= 0 ? "subject-hit-" + cursor : undefined,
                onFocus: () => {
                  if (c[field] && !c.code) find(c[field]);
                },
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  find(e.target.value);
                  match(e.target.value, field === "code");
                },
                onBlur: () => {
                  search(undefined);
                  if (field === "code") change({ code: normalCode(c.code) });
                },
                onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
                  if (!active || e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    search(undefined);
                    return;
                  }
                  if (!hits.length) return;
                  if (e.key === "Enter" && cursor >= 0) {
                    e.preventDefault();
                    pick(hits[cursor]);
                  }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const next = Math.max(
                      0,
                      Math.min(
                        hits.length - 1,
                        cursor + (e.key === "ArrowDown" ? 1 : -1),
                      ),
                    );
                    move(next);
                    show((n) => Math.max(n, next + 1));
                    requestAnimationFrame(() =>
                      document
                        .getElementById("subject-hit-" + next)
                        ?.scrollIntoView({ block: "nearest" }),
                    );
                  }
                },
              };
            };
            const matches = visible && (
              <div
                className="cr-matches"
                onMouseDown={(e) => e.preventDefault()}
              >
                <small role="status">
                  {hits.length
                    ? "전 학과·교양 " + hits.length.toLocaleString() + "건"
                    : "일치하는 과목이 없습니다. 직접 입력할 수 있습니다."}
                </small>
                {hits.length > 0 && (
                  <div
                    role="listbox"
                    id="subject-hits"
                    aria-label="과목 후보"
                  >
                    {hits.slice(0, limit).map((hit, k) => (
                      <button
                        id={"subject-hit-" + k}
                        key={hit.key}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={cursor === k}
                        onClick={() => pick(hit)}
                      >
                        <span>
                          {hit.c.name}
                          {hit.alias && " · " + hit.alias}
                        </span>
                        <small>
                          {hit.c.code || "번호 직접 입력"} ·{" "}
                          {hit.c.credits < 0
                            ? "학점 확인"
                            : hit.c.credits + "학점"}
                          {hit.year && " · " + hit.year + " 요람"}
                          {hit.group && " · " + hit.group}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
                {hits.length > limit && (
                  <button
                    type="button"
                    className="cr-template"
                    tabIndex={-1}
                    onClick={() => show(limit + 20)}
                  >
                    검색 결과 더 보기
                  </button>
                )}
              </div>
            );
            const fields = [
              <input
                key="code"
                {...inputProps("code")}
                value={c.code}
                maxLength={30}
                data-field="code"
                placeholder={example}
              />,
              <input
                key="name"
                {...inputProps("name")}
                maxLength={100}
                value={c.name}
                placeholder="과목명"
              />,
              <select
                key="grade"
                value={c.grade}
                onChange={(e) =>
                  change({
                    grade: e.target.value,
                    ...(e.target.value === "W" ? { accepted: false } : {}),
                  })
                }
              >
                <option value="">선택</option>
                {options(availableGrades)}
              </select>,
              <input
                key="credits"
                type="number"
                min="0"
                max="30"
                step="0.1"
                value={c.credits < 0 ? "" : c.credits}
                onChange={(e) =>
                  change({
                    credits:
                      e.target.value === "" ? -1 : Number(e.target.value),
                  })
                }
              />,
              <select
                key="category"
                value={c.category}
                onChange={(e) => change({ category: e.target.value })}
              >
                <option value="">선택</option>
                {options(categories)}
              </select>,
              <input
                key="year"
                type="number"
                min="1900"
                max="2200"
                value={c.year || ""}
                onChange={(e) => change({ year: Number(e.target.value) })}
              />,
              <select
                key="term"
                value={c.term}
                onChange={(e) => change({ term: e.target.value })}
              >
                <option value="">선택</option>
                {options(seasons)}
              </select>,
              <select
                key="level"
                value={unit(c.level)}
                onChange={(e) => change({ level: Number(e.target.value) })}
              >
                <option value={0}>미지정</option>
                {options(
                  Array.from({ length: 9 }, (_, i) => String((i + 1) * 1000)),
                )}
              </select>,
              <select
                key="area"
                value={c.area || ""}
                onChange={(e) => change({ area: e.target.value || undefined })}
              >
                <option value="">없음</option>
                {options([...new Set([...areas, ...(c.area ? [c.area] : [])])])}
              </select>,
              <input
                key="retake"
                type="checkbox"
                checked={!!c.retake}
                onChange={(e) => change({ retake: e.target.checked })}
              />,
              <input
                key="accepted"
                type="checkbox"
                checked={c.accepted !== false}
                onChange={(e) => change({ accepted: e.target.checked })}
              />,
            ];
            return (
              <div
                className={
                  multi ? "cr-grid" + (review ? " cr-review" : "") : "cr-form"
                }
                key={c.id}
              >
                {review && (
                  <button
                    type="button"
                    className="cr-brief"
                    aria-expanded={expanded.has(c.id)}
                    onClick={() =>
                      expand((prev) => {
                        const next = new Set(prev);
                        if (next.has(c.id)) next.delete(c.id);
                        else next.add(c.id);
                        return next;
                      })
                    }
                  >
                    <span>
                      <strong>{c.name || c.code || "새 과목"}</strong>
                      <small>
                        {c.year && c.term
                          ? c.year + "년 " + c.term
                          : "학기 미확인"}{" "}
                        · {c.code || "번호 미확인"} ·{" "}
                        {c.credits < 0 ? "학점 미확인" : c.credits + "학점"}
                      </small>
                    </span>
                    <span>
                      <strong>{c.grade || "성적 확인"}</strong>
                      <small>{expanded.has(c.id) ? "접기" : "수정"}</small>
                    </span>
                  </button>
                )}
                {(multi ||
                  choices.length > 0 ||
                  repeat ||
                  (error && problems[i])) && (
                  <div className="cr-status">
                    {source && (info?.files ?? 0) > 1 && (
                      <small className="muted">파일 {source}</small>
                    )}
                    {problems[i] && (
                      <div role="alert">수정 필수 · {problems[i]}</div>
                    )}
                    {choices.length > 0 && (
                      <select
                        style={{ maxWidth: "100%" }}
                        aria-label={c.name + " 학정번호 후보"}
                        value=""
                        onChange={(e) => match(e.target.value, true)}
                      >
                        <option value="" disabled>
                          번호 선택
                        </option>
                        {options(choices)}
                      </select>
                    )}
                    {review && prior && (
                      <div className="cr-compare">
                        <span>
                          {original ? "기존" : "앞 행"} {prior.grade} ·{" "}
                          {prior.credits}학점
                        </span>
                        <button onClick={() => remove(c.id)}>
                          {original ? "기존 유지" : "앞 행 유지"}
                        </button>
                        <button
                          onClick={() =>
                            original
                              ? rewrite(c.id, original.id)
                              : remove(prior.id)
                          }
                        >
                          이 행으로 교체
                        </button>
                      </div>
                    )}
                    {replaced && (
                      <div className="cr-compare">
                        기존 행 교체 예정
                        <button onClick={() => rewrite(c.id, "")}>
                          교체 취소
                        </button>
                      </div>
                    )}
                    {repeat && <div>재수강 확인</div>}
                    {notes.length > 0 && (
                      <div className="muted">
                        확인 필요 · {notes.join(", ")}
                      </div>
                    )}
                    {!problems[i] && !repeat && !notes.length && !replaced && (
                      <span className="muted">{i + 1}</span>
                    )}
                  </div>
                )}
                {fields.map((field, j) => (
                  <Fragment key={columns[j]}>
                    <label
                      className={
                        j > 8 ? "cr-check" : !multi && j === 8 ? "cr-wide" : ""
                      }
                    >
                      <span className={multi ? "sr-only" : ""}>
                        {columns[j]}
                      </span>
                      {field}
                    </label>
                    {!multi && j === 1 && matches}
                  </Fragment>
                ))}
                {!multi && (
                  <MajorChoice
                    profile={profile}
                    c={c}
                    all={all}
                    change={change}
                  />
                )}
                {!multi && <CourseSection c={c} others={all} change={change} />}
                {multi && matches}
                {multi && (
                  <button
                    aria-label={String(i + 1) + "행 빼기"}
                    title="입력 행 빼기"
                    className="icon-btn"
                    onClick={() => remove(c.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {review && (
          <label className="row">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            원본과 비교해 {rows.length}개 과목과 중복을 확인했습니다.
          </label>
        )}
        {error && !valid && (
          <p role="alert">
            필수 항목(학정번호, 과목명, 학기, 성적)을 채우고 중복과 학점 범위를 확인하세요.
          </p>
        )}
        <div className="split cr-wrap">
          {mode === "add" || review ? (
            <button
              className="btn"
              onClick={() => {
                const previous = rows.filter(inView).at(-1)?.course;
                setScope("all");
                filter(false);
                blockFilter(false);
                const added = blank(previous);
                expand((prev) => new Set([...prev, added.course.id]));
                setRows((rs) => [...rs, added]);
                setChecked(false);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLInputElement>(
                      '.cr-grid:last-child input[data-field="code"]',
                    )
                    ?.focus(),
                );
              }}
            >
              <Plus size={16} />행 추가
            </button>
          ) : (
            <span />
          )}
          <div className="row">
            <button className="btn" onClick={close}>
              취소
            </button>
            <button
              className="btn primary"
              disabled={(review && !checked) || !rows.length}
              onClick={() => {
                if (!valid) {
                  setError(true);
                  expand(
                    (prev) =>
                      new Set([
                        ...prev,
                        ...rows
                          .filter((r, i) => problems[i])
                          .map((r) => r.course.id),
                      ]),
                  );
                  setScope("all");
                  filter(false);
                  blockFilter(false);
                  return;
                }
                const edits = new Map(
                  rows.map(({ course: c }) => [
                    target(c),
                    {
                      ...c,
                      id: target(c),
                      code: normalCode(c.code),
                      name: c.name.trim(),
                    },
                  ]),
                );
                commit([
                  ...courses.map((c) => edits.get(c.id) ?? c),
                  ...Array.from(edits.values()).filter(
                    (r) => !courses.some((c) => c.id === r.id),
                  ),
                ]);
              }}
            >
              {multi ? rows.length + "개 저장" : "저장"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** 현재 학과 전공 인정 여부. 학과를 바꿨거나 교차인정을 받은 과목을 사용자가 바로잡는다. */
function MajorChoice({
  profile,
  c,
  all,
  change,
}: {
  profile: Profile;
  c: Course;
  all: Course[];
  change: (patch: Partial<Course>) => void;
}) {
  const note = majorNote(
    profile,
    all.map((x) => (x.id === c.id ? { ...x, countsAsMajor: undefined } : x)),
    c.id,
  );
  const value =
    c.countsAsMajor === undefined ? "" : c.countsAsMajor ? "yes" : "no";
  return (
    <label className="cr-wide">
      <span>{profile.department} 전공 인정</span>
      <select
        value={value}
        onChange={(e) =>
          change({
            countsAsMajor:
              e.target.value === "" ? undefined : e.target.value === "yes",
          })
        }
      >
        <option value="">자동 (학과 교과과정·교차인정 규정)</option>
        <option value="yes">전공으로 인정받음</option>
        <option value="no">전공으로 세지 않음</option>
      </select>
      <small className="muted">
        {note && note.kind !== "manual"
          ? "자동 판단: " + note.text
          : "자동 판단: 입력한 이수 구분을 그대로 씁니다."}
      </small>
    </label>
  );
}
