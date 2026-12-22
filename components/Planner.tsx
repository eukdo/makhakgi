"use client";
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  GripVertical,
  Pencil,
  ArrowRightLeft,
  X,
} from "lucide-react";
import {
  activePlan,
  assign,
  estimate,
  nextSemester,
  ordered,
  period,
  planned,
  sum,
  upcoming,
  warnings,
} from "@/lib/academic";
import {
  categories,
  seasons,
  uid,
  termKey,
  type Course,
  type Data,
  type Plan,
  type Subject,
  type Semester,
} from "@/lib/types";
import { evaluate, hasCurriculum } from "@/lib/engine";
import { AutoPlan, SemesterMix } from "./AutoPlan";
import {
  arrange,
  meetingText,
  matchesCredits,
  handbook,
  offeredTerms,
  scheduleFor,
  sectionChoices,
} from "@/lib/timetable";
import {ChangeSection,SectionSelect,useSections} from "./SectionSelect";
import { LiveCourseInfo, SyllabusButton } from "./Syllabus";
import { Week } from "./TimePlan";
import { PasteButton, ReviewPaste, TagChips } from "./ReviewTags";
import { springSubjects } from "@/lib/spring-2027";
import { InstructorReviews } from "./InstructorReviews";
import { instructors, instructorOf, tagsFor, supportsTeachers } from "@/lib/instructors";
import { videoInfo, type CourseTags } from "@/lib/course-tags";
import { departmentOf, programFor } from "@/lib/schools/yonsei/programs";
import { crossCredits } from "@/lib/schools/yonsei/program-designations";
import { schoolOf } from "@/lib/schools";
import { searchSubjects, type Hit } from "@/lib/subject-search";
import { candidates, catalogFor } from "@/lib/program-courses";
import { preferenceFor, programFields } from "@/lib/program-model";
import { suggestions } from "@/lib/advisor";
import { normalCode, validCourse } from "@/lib/import";
import {
  areas,
  reference,
  aiSource,
  reviewNote,
} from "@/lib/catalog";
import { fields, fitPreferences } from "@/lib/recommender";
import { ExternalLink, Search } from "lucide-react";
import History from "./History";
import "./explore.css";
import { useAccess } from "@/lib/access-context";
import type { Comparison } from "@/lib/server/pro";
import { Bar, Button, Modal } from "./ui";
type Props = {
  data: Data;
  save: (d: Data, msg: string) => void;
  go: (n: number) => void;
};
function summary(d: Data, p: Plan) {
  const results = evaluate(d.profile, d.courses, planned(p));
  const total = results.find((r) => r.id === "total")!;
  return (
    <div className="split wrap">
      <div>
        <h3>{p.name}</h3>
        <small className="muted">학점 도달 예상 · {estimate(d, p)}</small>
      </div>
      <div className="row wrap">
        <b>
          {total.current} / {total.required || "–"}학점
        </b>
        <span className="muted">
          미충족 {results.filter((r) => r.status === "미충족").length}개 · 확인
          필요 {results.filter((r) => !r.verified).length}개
        </span>
      </div>
    </div>
  );
}
// 계획 비교 asks the server for every plan's totals at once.
function Compare({ d }: { d: Data }) {
  const access = useAccess();
  const [rows, set] = useState<Comparison>();
  const [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    access
      .pro<Comparison>({ action: "compare", data: d })
      .then((r) => live && set(r))
      .catch((e: Error) => live && fail(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);
  if (error) return <p className="warning">{error}</p>;
  if (!rows) return <p className="muted">계획을 비교하고 있어요…</p>;
  return (
    <>
      {d.plans.map((x) => {
        const r = rows.find((row) => row.id === x.id);
        return (
          <div key={x.id} className="panel stack">
            <div className="split wrap">
              <div>
                <h3>{x.name}</h3>
                <small className="muted">
                  학점 도달 예상 · {r?.estimate ?? "–"}
                </small>
              </div>
              {r && (
                <div className="row wrap">
                  <b>
                    {r.current} / {r.required || "–"}학점
                  </b>
                  <span className="muted">
                    미충족 {r.unmet}개 · 확인 필요 {r.review}개
                  </span>
                </div>
              )}
            </div>
            {ordered(x.semesters).map((s) => (
              <div key={s.id}>
                {period(s)} · {s.leave ? "휴학" : sum(s.courses) + "학점"}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
function replace(d: Data, p: Plan) {
  return { ...d, plans: d.plans.map((x) => (x.id === p.id ? p : x)) };
}
export function Planner({
  data: d,
  save,
  go,
  startAI,
}: Props & { startAI?: boolean }) {
  const p = activePlan(d);
  const access = useAccess();
  const [editingSection,editSection]=useState("");
  const sectionTerm=p.semesters.find(s=>s.courses.some(c=>c.id===editingSection));
  const sectionCourse=sectionTerm?.courses.find(c=>c.id===editingSection);
  const [infoId, showInfo] = useState("");
  const infoCourse = p.semesters.flatMap((s) => s.courses).find((c) => c.id === infoId);
  const [draft, edit] = useState<Semester | null>(null),
    [mode, set] = useState(startAI && hasCurriculum(d.profile) ? "auto" : ""),
    [moving, move] = useState<Course | null>(null),
    [addTo, pick] = useState(""),
    [error, fail] = useState("");
  function close() {
    editSection("");
    showInfo("");
    edit(null);
    set("");
    move(null);
    pick("");
    fail("");
  }
  function update(semesters: Semester[], msg: string) {
    save(replace(d, { ...p, semesters: ordered(semesters) }), msg);
    close();
  }
  function matchSections(s: Semester) {
    const schedule = scheduleFor(s.year, s.term, { mode: "practice", weekend: s.courses.some(c => /[토일]/.test(c.meeting?.time ?? "")) });
    if (!schedule) {
      fail(period(s) + "에 적용할 정규학기 분반 자료가 없습니다.");
      return;
    }
    const locked = new Map<string, string>();
    for (const c of s.courses) {
      if (!c.meeting) continue;
      const m = c.meeting;
      if (
        m.sourceTerm !== schedule.sourceTerm ||
        !schedule.index
          .get(c.code)
          ?.some(
            (x) =>
              x.section === m.section &&
              matchesCredits(x, c.credits, m.section) &&
              x.time === m.time &&
              x.campus === m.campus,
          )
      ) {
        fail(
          c.name +
            "의 저장된 분반이 보유 자료와 다릅니다. AI 수강 설계에서 최신 편람을 가져와 주세요.",
        );
        return;
      }
      locked.set(c.code, m.section);
    }
    const rows = s.courses.filter((c) =>
      schedule.index.get(c.code)?.some((x) => matchesCredits(x,c.credits,locked.get(c.code))),
    );
    const meetings = arrange(rows, schedule, locked);
    if (!meetings || rows.length === locked.size) {
      fail(
        period(s) +
          (meetings
            ? "의 추가 과목에 맞는 분반이 보유 자료에 없습니다."
            : "에 시간이 겹치지 않는 분반 조합을 찾지 못했습니다."),
      );
      return;
    }
    const matches = new Map(rows.map((c, i) => [c, meetings[i]]));
    const courses = s.courses.map((c) =>
      c.meeting || !matches.has(c) ? c : { ...c, meeting: matches.get(c) },
    );
    update(
      p.semesters.map((t) => (t === s ? { ...s, courses } : t)),
      (schedule.simulation
        ? schedule.sourceTerm + " 기준 모의 시간표"
        : schedule.provisional ? "개설 예정 분반" : "실제 분반") + " 적용을 완료했습니다.",
    );
  }
  function transfer(id: string, to: string) {
    const dest = p.semesters.find((s) => s.id === to),
      c = planned(p).find((x) => x.id === id);
    if (!c || !dest || dest.leave || dest.courses.some((x) => x.id === id))
      return;
    if (dest.courses.some((x) => x.code === c.code)) {
      fail("해당 학기에 이미 추가한 과목입니다.");
      return;
    }
    update(
      p.semesters.map((s) =>
        s === dest
          ? {
              ...s,
              courses: [
                ...s.courses,
                { ...c, year: s.year, term: s.term, meeting: undefined },
              ],
            }
          : { ...s, courses: s.courses.filter((x) => x.id !== id) },
      ),
      "과목을 이동했습니다.",
    );
  }
  function create(plan: Plan) {
    save(
      { ...d, active: plan.id, plans: [...d.plans, plan] },
      "계획을 추가했습니다.",
    );
    close();
  }
  return (
    <div className="stack">
      <div className="split wrap">
        <div className="row wrap">
          <select
            aria-label="현재 계획"
            value={p.id}
            onChange={(e) =>
              save(
                { ...d, active: e.target.value },
                "적용할 계획을 변경했습니다.",
              )
            }
          >
            {d.plans.map((x) => (
              <option value={x.id} key={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <button
            aria-label="계획 이름 변경"
            className="icon-btn"
            onClick={() => set("rename")}
          >
            <Pencil />
          </button>
          <button className="btn" onClick={() => set("new")}>
            새 계획
          </button>
          {d.plans.length > 1 && (
            <button
              className="icon-btn"
              aria-label="계획 삭제"
              onClick={() => set("delete")}
            >
              <Trash2 />
            </button>
          )}
        </div>
        <div className="row wrap">
          <button
            className="btn"
            onClick={() =>
              access.can("compare") ? set("compare") : access.signIn()
            }
          >
            계획 비교
          </button>
          {hasCurriculum(d.profile) && (
            <button
              className="btn"
              onClick={() =>
                access.can("autoPlan") ? set("auto") : access.signIn()
              }
            >
              AI 수강 설계
            </button>
          )}
          <Button onClick={() => edit(nextSemester(d))}>
            <Plus />
            학기 추가
          </Button>
        </div>
      </div>
      <div className="panel stack">
        {summary(d, p)}
        <div className="split wrap">
          <small className="muted">
            이수 중 및 계획 과목 통과 가정 · 예상 시점은 총학점 기준입니다.
          </small>
          <button className="more" onClick={() => go(1)}>
            졸업요건 보기
          </button>
        </div>
      </div>
      {error && !moving && !draft && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      <div className="semesters">
        {ordered(p.semesters).map((s) => (
          <section
            key={s.id}
            className="panel semester stack"
            onDragOver={(e) => {
              if (!s.leave) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              transfer(e.dataTransfer.getData("text/plain"), s.id);
            }}
          >
            <div className="split">
              <h2>{period(s)}</h2>
              <button
                aria-label={period(s) + " 수정"}
                className="icon-btn"
                onClick={() => edit(s)}
              >
                <Pencil />
              </button>
            </div>
            {s.leave ? (
              <p className="muted">휴학</p>
            ) : (
              <>
                <div className="split">
                  <span>{s.courses.length}과목</span>
                  <b className={sum(s.courses) > s.limit ? "danger" : ""}>
                    {sum(s.courses)} / {s.limit}학점
                  </b>
                </div>
                <Bar value={sum(s.courses)} max={s.limit} />
                <SemesterMix courses={s.courses} />
                <Week s={s} />
                {s.courses.some((c) => !c.meeting) &&
                  s.year >= 2027 &&
                  ["1학기", "2학기"].includes(s.term) && (
                    <button className="btn" onClick={() => matchSections(s)}>
                      분반 맞추기
                    </button>
                  )}
                <div>
                  {s.courses.map((c) => (
                    <div
                      className="row plan-course"
                      key={c.id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", c.id)
                      }
                    >
                      <GripVertical className="muted" size={15} />
                      <span>
                        {c.name} {instructorOf(c.meeting)} <TagChips code={c.code} tags={tagsFor(d, c.code, c.meeting)} />
                        <small className="muted block">
                          {c.code} · {c.category} · {c.credits}학점
                        </small>
                        {c.meeting ? (
                          <small className="block muted">
                            {meetingText(c)}
                          </small>
                        ) : (
                          <small className="block muted">분반 미배정</small>
                        )}
                        <span className="plan-course-actions">
                        <button type="button" className="catalog-link" aria-label={c.name+" 분반 변경"} onClick={()=>editSection(c.id)}>
                          {c.meeting ? "분반 변경" : "분반 선택"}
                        </button>
                        {c.code && (
                          <button type="button" className="catalog-link" aria-label={c.name + " 강의 정보"} onClick={() => showInfo(c.id)}>
                            강의 정보
                          </button>
                        )}
                        </span>
                      </span>
                      <button
                        className="icon-btn"
                        aria-label={c.name + " 이동"}
                        onClick={() => move(c)}
                      >
                        <ArrowRightLeft />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={c.name + " 삭제"}
                        onClick={() =>
                          update(
                            p.semesters.map((t) =>
                              s === t
                                ? {
                                    ...s,
                                    courses: s.courses.filter((x) => x !== c),
                                  }
                                : t,
                            ),
                            "계획에서 과목을 삭제했습니다.",
                          )
                        }
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
                {warnings(s, d, p).map((w, i) => (
                  <small className="warning" key={i}>
                    {w}
                  </small>
                ))}
                <button className="btn" onClick={() => pick(s.id)}>
                  <Plus />
                  과목 추가
                </button>
              </>
            )}
          </section>
        ))}
      </div>
      {!p.semesters.length && (
        <div className="panel stack">
          <h2>첫 수강 학기를 만들어 보세요.</h2>
          <p className="muted">
            학기를 추가한 뒤 과목을 담으세요.{" "}
            {hasCurriculum(d.profile)
              ? "AI 수강 설계로 후보 과목을 확인할 수 있습니다."
              : "AI 수강 설계는 졸업 기준이 등록된 학적에서 사용할 수 있습니다."}
          </p>
        </div>
      )}
      <p className="muted">
        다른 학기로 옮기면 분반이 해제됩니다.
      </p>
      {draft && (
        <Modal
          title={
            p.semesters.some((x) => x.id === draft.id)
              ? "학기 수정"
              : "학기 추가"
          }
          close={close}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const rest = p.semesters.filter((s) => s.id !== draft.id);
              if (rest.some((s) => termKey(s) === termKey(draft)))
                return fail("같은 학기가 이미 있습니다.");
              update(
                [
                  ...rest,
                  {
                    ...draft,
                    courses: draft.courses.map((c) => ({
                      ...c,
                      year: draft.year,
                      term: draft.term,
                      meeting:
                        c.year === draft.year && c.term === draft.term
                          ? c.meeting
                          : undefined,
                    })),
                  },
                ],
                "학기를 저장했습니다.",
              );
            }}
          >
            <label>
              수강 연도
              <input
                type="number"
                min={1900}
                max={2200}
                required
                value={draft.year || ""}
                onChange={(e) => edit({ ...draft, year: +e.target.value })}
              />
            </label>
            <label>
              학기
              <select
                value={draft.term}
                onChange={(e) => edit({ ...draft, term: e.target.value })}
              >
                {seasons.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              최대 학점
              <input
                type="number"
                min={0.5}
                step={0.5}
                max={300}
                required
                value={draft.limit || ""}
                onChange={(e) => edit({ ...draft, limit: +e.target.value })}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                disabled={!!draft.courses.length}
                checked={draft.leave}
                onChange={(e) => edit({ ...draft, leave: e.target.checked })}
              />
              휴학 {draft.courses.length > 0 && "· 과목 이동 후 변경 가능"}
            </label>
            {error && (
              <p role="alert" className="danger">
                {error}
              </p>
            )}
            <Button>학기 저장</Button>
            {p.semesters.some((s) => s.id === draft.id) && (
              <button
                type="button"
                className="btn danger"
                onClick={() =>
                  update(
                    p.semesters.filter((s) => s.id !== draft.id),
                    "학기를 삭제했습니다.",
                  )
                }
              >
                학기 및 계획 과목 삭제
              </button>
            )}
          </form>
        </Modal>
      )}
      {moving && (
        <Modal title={moving.name + " 이동"} close={close}>
          <div className="stack">
            {upcoming(p)
              .filter((x) => !x.courses.includes(moving))
              .map((s) => (
                <button
                  key={s.id}
                  className="btn"
                  onClick={() => transfer(moving.id, s.id)}
                >
                  {period(s)}
                </button>
              ))}
            {upcoming(p).length < 2 && "이동할 학기를 먼저 추가해 주세요."}
            {error && <p className="danger">{error}</p>}
          </div>
        </Modal>
      )}
      {infoCourse && (
        <Modal title="강의 정보" close={close}>
          <LiveCourseInfo
            code={infoCourse.code}
            name={infoCourse.name}
            taken={d.courses.some(
              (c) => normalCode(c.code) === normalCode(infoCourse.code),
            )}
          />
        </Modal>
      )}
      {sectionTerm && sectionCourse && (
        <Modal title="분반 변경" close={close}>
          <ChangeSection s={sectionTerm} c={sectionCourse} apply={meeting=>update(
            p.semesters.map(t=>t===sectionTerm?{...t,courses:t.courses.map(c=>c===sectionCourse?{...c,meeting}:c)}:t),
            meeting?"분반을 변경했습니다.":"분반을 해제했습니다."
          )}/>
        </Modal>
      )}
      {addTo && (
        <Modal title="계획에 과목 추가" close={close} wide tall>
          <Explore
            data={d}
            save={(data, msg) => {
              save(data, msg);
              close();
            }}
            go={go}
            destination={addTo}
          />
        </Modal>
      )}
      {mode === "compare" && access.can("compare") && (
        <Modal title="계획 비교" close={close} wide>
          <div className="stack">
            {d.plans.length === 1 &&
              "새 계획을 추가하면 나란히 비교할 수 있어요."}
            <Compare d={d} />
          </div>
        </Modal>
      )}
      {mode === "auto" && access.can("autoPlan") && <AutoPlan data={d} close={close} create={create} />}
      {mode === "delete" && (
        <Modal title="계획 삭제" close={close}>
          <div className="stack">
            {p.name}의 모든 학기를 삭제할까요?
            <Button
              variant="destructive"
              onClick={() => {
                const plans = d.plans.filter((x) => x !== p);
                save(
                  { ...d, plans, active: plans[0].id },
                  "계획을 삭제했습니다.",
                );
                close();
              }}
            >
              삭제
            </Button>
          </div>
        </Modal>
      )}
      {["new", "rename"].includes(mode) && (
        <Modal
          title={mode === "new" ? "새 계획" : "계획 이름 변경"}
          close={close}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget),
                name = String(form.get("name")).trim();
              if (!name || d.plans.some((x) => x.name === name))
                return fail("다른 계획 이름을 입력하세요.");
              if (mode === "new")
                create({
                  name,
                  id: uid(),
                  semesters: form.has("copy")
                    ? structuredClone(p.semesters)
                    : [],
                });
              else {
                save(replace(d, { ...p, name }), "이름을 변경했습니다.");
                close();
              }
            }}
          >
            <label>
              계획 이름
              <input
                name="name"
                maxLength={80}
                required
                defaultValue={mode === "rename" ? p.name : ""}
              />
            </label>
            {mode === "new" && (
              <label className="row">
                <input type="checkbox" name="copy" defaultChecked />
                현재 계획 복사
              </label>
            )}
            {error && <span className="danger">{error}</span>}
            <Button>저장</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
export function Explore({
  data: d,
  save,
  go,
  destination,
}: Props & { destination?: string }) {
  const p = activePlan(d);
  const [message, note] = useState("");
  const [browse, setBrowse] = useState(false);
  const [picked, setPicked] = useState<Subject>();
  const [limit, showMore] = useState(40);
  const [q, search] = useState(""),
    [cat, filter] = useState(""),
    [level, year] = useState(""),
    [term, season] = useState(""),
    [dept, department] = useState(""),
    [area, setArea] = useState(""),
    [dest, select] = useState(destination || upcoming(p)[0]?.id || "");
  // 모든 학과가 선택한 학적의 연도별 후보를 같은 방식으로 탐색한다.
  const program = programFor(d.profile);
  const school = schoolOf(d.profile);
  const portal = school?.links.portal;
  const catalog = useMemo(() => (program ? candidates(program) : []), [program]);
  const list = useMemo(() => suggestions(d, catalog), [d, catalog]);
  const disciplines = (x: Subject) =>
    x.department ||
    (x.category.startsWith("전공")
      ? program?.department ?? "전공"
      : x.category === "미분류"
        ? (departmentOf(x.code) ?? "기타 학과")
        : "교양 및 공통");
  const [group, setGroup] = useState("전체");
  const [field, setField] = useState("");
  const [hide, setHide] = useState(false);
  // 강의평 태그·동강 필터, and the paste dialog (null: no course chosen yet).
  const [style, setStyle] = useState<string[]>([]);
  const [paste, setPaste] = useState<Subject | null>();
  const tagged = d.reviewTags ?? {};
  const styles: Record<string, (code: string, t?: CourseTags) => boolean> = {
    꿀강: (code, t) => !!t?.honey,
    명강: (code, t) => !!t?.great,
    동강: (code, t) => videoInfo(code).full,
    "동강 포함": (code, t) => {
      const v = videoInfo(code);
      return v.full || v.blended || !!t?.video;
    },
    "과제 없음": (code, t) => t?.homework === "없음",
    "팀플 없음": (code, t) => t?.team === "없음",
    "출석 체크 없음": (code, t) => t?.attendance === "반영안함",
    "시험 한 번 이하": (code, t) =>
      t?.exams === "없음" || t?.exams === "한 번",
    "학점 너그러움": (code, t) => t?.grading === "너그러움",
    "강의평 태그 있음": (code, t) => !!t,
  };
  const reviewsFor = (code: string) => [tagged[code], ...Object.values(d.instructorTags?.[code] ?? {})];
  const teacherQuery = q.replace(/\s+/g, "").toLowerCase();
  const teacherMatches = (name: string) => name.replace(/\s+/g, "").toLowerCase().includes(teacherQuery);
  const rank = useMemo(
    () =>
      field
        ? program
          ? preferenceFor(d, catalog, [field], false)
          : fitPreferences(d, [field], false)
        : undefined,
    [field, d, catalog, program],
  );
  const groups: Record<string, (c: Subject) => boolean> = {
    전체: () => true,
    "내 전공": (c) => c.category.startsWith("전공"),
    "교양 및 공통": (c) =>
      !c.category.startsWith("전공") && c.category !== "미분류",
    "다른 학과": (c) => c.category === "미분류",
    "교양 교차인정": (c) =>
      !!reference(c.code)?.cross ||
      !!(program && crossCredits(program)[c.code]),
    "이름 변경": (c) => !!reference(c.code)?.former,
  };
  const s =
    p.semesters.find((t) => t.id === dest && !t.leave) ?? upcoming(p)[0];
  const schedule=useSections(s);
  const [sections,setSections]=useState<Record<string,string>>({});
  const [manualCode,setManualCode]=useState("");
  const [manualCredits,setManualCredits]=useState(3);
  const selectSection=(code:string,section="")=>setSections(prev=>({...prev,[code]:section}));
  function sectionProps(code:string,credits:number) {
    const choices=sectionChoices(schedule,code,s?.courses??[]);
    const selected=choices.find(x=>x.meeting.section===sections[code] && !x.conflict && (credits<0||x.credits<0||credits===x.credits));
    return {choices,code,credits,selected:selected?.meeting,simulation:schedule?.simulation,term:schedule?.sourceTerm,unassigned:s?.courses.some(c=>!c.meeting)};
  }
  const selectedYear = Math.max(s?.year ?? 2027, 2027);
  const directory = useMemo(
    () => searchSubjects("", selectedYear, catalogFor(d.profile)),
    [d.profile, selectedYear],
  );
  const visible = (c: Subject) =>
    offeredTerms(c.code).size > 0 && (!area || c.area === area);
  const subjects = directory.map(hit => hit.c).filter(visible);
  const hits = useMemo(() => {
    if (!q.trim()) return directory;
    const results = searchSubjects(normalCode(q), selectedYear, catalogFor(d.profile));
    const found = new Set(results.map(h => h.key));
    const query = q.replace(/\s+/g, "").toLowerCase();
    return results.concat(directory.filter(({c}) => !found.has(c.code) &&
      instructors(c.code, d.instructorTags?.[c.code]).some(row =>
        row.name.replace(/\s+/g, "").toLowerCase().includes(query))).map(hit => ({ ...hit, score: 0 })));
  }, [q, selectedYear, directory, d.profile, d.instructorTags]);
  const regular = new Set(catalog.map(c => c.code));
  const matched = new Map(hits.map(hit => [hit.key, hit]));
  const taken = new Set(
    [...d.courses, ...planned(p)]
      .filter(
        (c) => c.accepted !== false && !["W", "F", "NP"].includes(c.grade),
      )
      .map((c) => normalCode(c.code)),
  );
  type Row = { c: Subject; seen: boolean; reason: string; hit?: Hit };
  const reasons = new Map(list.map(row => [row.c.code, row.reason]));
  const all: Row[] = hits.filter(hit => visible(hit.c)).map(hit => ({
    c: hit.c, hit: regular.has(hit.c.code) && hit.c.credits >= 0 ? undefined : hit, seen: taken.has(hit.c.code), reason: reasons.get(hit.c.code) ?? "",
  }));
  const rows = all.filter(
    ({ c, seen }) =>
      (!hide || !seen) &&
      (groups[group] ?? groups["전체"])(c) &&
      (!cat || c.category === cat) &&
      (!level || String(c.yearLevel) === level) &&
      (!term ||
        offeredTerms(c.code).has("2027-" + term)) &&
      (!dept || disciplines(c) === dept) &&
      (!style.length || (matched.get(c.code)?.score === 0
        ? instructors(c.code, d.instructorTags?.[c.code]).filter(r => teacherMatches(r.name)).map(r => r.tags)
        : reviewsFor(c.code)).some(t => style.every(k => styles[k]?.(c.code, t)))),
  );
  if (q.trim() || rank)
    rows.sort((a, b) => {
      if (q.trim()) {
        const score = (row: Row) =>
          row.hit?.score ?? matched.get(row.c.code)?.score ?? 0;
        const diff = score(b) - score(a);
        if (diff) return diff;
      }
      return rank ? rank(b.c.code) - rank(a.c.code) : 0;
    });
  const pickSubject = (choice?: Subject) => {
    setBrowse(false);
    setPicked(choice);
    setManualCode(choice?.code??"");
    setManualCredits(choice?.credits??3);
    note("");
    if (choice)
      requestAnimationFrame(() =>
        document
          .querySelector(".custom-plan[open]")
          ?.scrollIntoView({ block: "center" }),
      );
  };
  const clear = () => {
    showMore(40);
    setGroup("전체");
    search("");
    filter("");
    year("");
    season("");
    department("");
    setArea("");
    setField("");
    setHide(false);
    setStyle([]);
  };
  const next = useMemo(() => nextSemester(d, p), [d, p]);
  if (browse) return <History data={d} save={save} picker={pickSubject} />;
  return (
    <div className="stack">
      {paste !== undefined && (
        <ReviewPaste
          data={d}
          subjects={subjects}
          initial={paste ?? undefined}
          save={save}
          close={() => setPaste(undefined)}
        />
      )}
      <section className="catalog-tools stack">
        <div className="split wrap">
          <h3>{program && program.department + " · "}과목 찾기</h3>
          <div className="row wrap catalog-actions">
            <PasteButton onClick={() => setPaste(null)} />
            {s ? (
              <button className="btn" onClick={() => setBrowse(true)}>
                대학요람에서 과목 선택
              </button>
            ) : (
              !destination && (
                <a className="btn" href="#explore/history">
                  이전 대학요람 보기
                </a>
              )
            )}
            {portal && (
              <a
                className="catalog-link"
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {portal.name} 수강편람 <ExternalLink />
              </a>
            )}
          </div>
        </div>
        <div className="row wrap catalog-groups">
          {Object.entries(groups).map(([key, check]) => (
            <button
              type="button"
              key={key}
              aria-pressed={group === key}
              onClick={() => {
                clear();
                setGroup(key);
              }}
            >
              {key} <span>{subjects.filter(check).length}</span>
            </button>
          ))}
        </div>
        <div
          className="row wrap catalog-groups tag-filters"
          role="group"
          aria-label="수업 스타일 태그"
        >
          <span className="muted">태그</span>
          {Object.entries(styles).map(([key, check]) => {
            const on = style.includes(key);
            return (
              <button
                type="button"
                key={key}
                aria-pressed={on}
                onClick={() => {
                  showMore(40);
                  setStyle(
                    on ? style.filter((x) => x !== key) : [...style, key],
                  );
                }}
              >
                {key}{" "}
                <span>
                  {subjects.filter((c) => !!c.code && reviewsFor(c.code).some(t => check(c.code, t))).length}
                </span>
              </button>
            );
          })}
        </div>
        <div className="row wrap filters">
          <label className="search-field grow">
            <Search size={16} />
            <input
              aria-label="과목명 또는 학정번호 검색"
              placeholder="과목명, 학정번호, 교수 이름"
              value={q}
              onChange={(e) => {
                showMore(40);
                search(e.target.value);
              }}
            />
          </label>
          {(
            [
              [
                "개설 소속",
                dept,
                department,
                [...new Set(subjects.map(disciplines))],
              ],
              ["교양 영역", area, setArea, areas],
              ["이수 구분", cat, filter, categories],
              ["학년", level, year, ["1", "2", "3", "4"]],
              ["편성 학기", term, season, ["1학기", "2학기"]],
            ] as const
          ).map(([label, value, set, values]) => (
            <select
              key={label}
              aria-label={label === "교양 영역" ? "교양 영역 필터" : label}
              value={value}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">{label} 전체</option>
              {values.map((x) => (
                <option value={x} key={x}>
                  {x}
                  {label === "학년" ? "학년" : ""}
                </option>
              ))}
            </select>
          ))}
        </div>
        <div className="row wrap catalog-extra">
          <select
            aria-label="관심 분야 정렬"
            value={field}
            onChange={(e) => setField(e.target.value)}
          >
            <option value="">미충족 요건 우선</option>
            {(program ? programFields : fields).map((f) => (
              <option key={f} value={f}>
                {f} 관련순
              </option>
            ))}
          </select>
          <label className="row">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => setHide(e.target.checked)}
            />
            이수·계획 과목 숨기기
          </label>
          <button type="button" onClick={clear} className="catalog-link">
            필터 초기화
          </button>
        </div>
      </section>
      <div className="split wrap">
        <b aria-live="polite">검색 결과 {rows.length}개</b>
        {s ? (
          <label className="row">
            추가할 학기
            <select value={s.id} onChange={(e) => {select(e.target.value);setSections({});}}>
              {upcoming(p).map((x) => (
                <option value={x.id} key={x.id}>
                  {period(x)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="row wrap">
            <button className="btn" onClick={() => go(3)}>
              학기 설정
            </button>
            {next.year <= 2200 && (
              <button
                className="btn"
                onClick={() => {
                  save(
                    replace(d, {
                      ...p,
                      semesters: ordered([...p.semesters, next]),
                    }),
                    period(next) + "를 만들었습니다.",
                  );
                  select(next.id);
                }}
              >
                <Plus />
                {period(next)} 만들기
              </button>
            )}
          </div>
        )}
      </div>
      <small className="muted">
        {s && schedule && (schedule.simulation ? schedule.sourceTerm+" 분반으로 만든 모의 시간표입니다. " : "선택한 학기의 분반을 표시합니다. ")}
        {group === "교양 교차인정"
          ? "대학요람 기준 최대 2과목(6학점)까지 인정됩니다. 소속·학번별 인정 여부를 확인하세요."
          : "2027-1학기 개설 예정 자료입니다. 최종 개설 여부와 학점은 연세포탈에서 확인하세요."}
        {group === "전체" &&
          " 추가 전에 학점과 이수 구분을 확인하세요."}
        {field && " 관심 분야 관련도순으로 정렬합니다."}
      </small>
      {s && (
        <details
          key={picked ? picked.code || picked.name : "manual"}
          open={picked ? true : undefined}
          className="panel custom-plan"
        >
          <summary>
            {picked
              ? "선택한 과목 확인"
              : "목록에 없는 과목 직접 입력"}
          </summary>
          {picked && (
            <p className="muted">
              해당 학기의 실제 개설 여부, 학점과 이수 구분을 확인하세요.
            </p>
          )}
          <form
            className="row wrap mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const code = normalCode(String(form.get("code")));
              const candidate = assign(
                {
                  code,
                  name: String(form.get("title")).trim(),
                  category: String(form.get("category")),
                  credits: Number(form.get("credits")),
                  level: Number(form.get("level")),
                  area: String(form.get("area")) || undefined,
                },
                s,
              );
              if (!validCourse(candidate, d.profile.scale))
                return note(
                  "학정번호와 과목 정보를 확인하세요. 개인정보는 입력할 수 없습니다.",
                );
              if (s.courses.some((c) => normalCode(c.code) === code))
                return note("이미 이 학기에 추가된 과목입니다.");
              if (code !== picked?.code && catalog.some((c) => c.code === code))
                return note(
                  "목록에 있는 학정번호입니다. 위 검색창에서 찾아 추가하세요.",
                );
              save(
                replace(d, {
                  ...p,
                  semesters: p.semesters.map((x) =>
                    x !== s
                      ? x
                      : {
                          ...s,
                          courses: [
                            ...s.courses,
                            {
                              ...catalog.find((x) => x.code === code),
                              ...candidate,
                              meeting: sectionProps(code,candidate.credits).selected,
                            },
                          ],
                        },
                  ),
                }),
                period(s) + "에 추가했습니다.",
              );
              setPicked(undefined);
              setManualCode("");
              setManualCredits(3);
              selectSection(code);
              e.currentTarget.reset();
              note("");
            }}
          >
            <input
              aria-label="학정번호"
              name="code"
              defaultValue={picked?.code}
              onChange={e=>setManualCode(normalCode(e.target.value))}
              maxLength={30}
              placeholder="학정번호"
              required
            />
            <input
              aria-label="과목명"
              name="title"
              defaultValue={picked?.name}
              maxLength={100}
              placeholder="과목명"
              required
            />
            <select
              aria-label="직접 입력 이수 구분"
              name="category"
              defaultValue={picked?.category ?? "일반선택"}
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <label className="row">
              학점
              <input
                name="credits"
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={manualCredits<0?"":manualCredits}
                onChange={e=>setManualCredits(e.target.value===""?-1:Number(e.target.value))}
                required
              />
            </label>
            <select
              aria-label="과목 단위"
              name="level"
              defaultValue={picked?.level}
            >
              {[0, 1000, 2000, 3000, 4000, 5000].map((x) => (
                <option key={x} value={x}>
                  {x ? x + "단위" : "단위 미지정"}
                </option>
              ))}
            </select>
            <select
              aria-label="교양 영역"
              name="area"
              defaultValue={picked?.area}
            >
              <option value="">영역 미지정</option>
              {areas.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {manualCode && <SectionSelect {...sectionProps(manualCode,manualCredits)} choose={choice=>{
              selectSection(manualCode,choice?.meeting.section);
              if(choice && choice.credits >= 0)setManualCredits(choice.credits);
            }}/>}
            <Button>계획에 추가</Button>
            {message && (
              <p role="alert" className="danger">
                {message}
              </p>
            )}
          </form>
        </details>
      )}
      <div className="panel results">
        {rows.slice(0, limit).map(({ c, reason, seen, hit }) => {
          const included = s?.courses.some((x) => x.code === c.code);
          const creditYear = springSubjects.get(c.code)?.creditYear;
          const options=s && !included ? sectionProps(c.code,c.credits) : undefined;
          const ref = reference(c.code);
          const opened = [...offeredTerms(c.code)]
            .sort()
            .map(([t, n]) => t.slice(5) + " " + n + "분반");
          const status = "2027년 개설 예정 · " + opened.join(" · ");
          return (
            <div key={hit?.key ?? c.code} className="split result">
              <div>
                <h3>
                  {c.name}{" "}
                  <small className="muted">{c.code || "학정번호 확인"}</small>{" "}
                  {c.code && <TagChips code={c.code} tags={tagged[c.code]} />}
                </h3>
                {c.code && tagged[c.code]?.summary && (
                  <small className="block muted">{tagged[c.code].summary}</small>
                )}
                <div className="muted">
                  {hit && !c.department && hit.group
                    ? hit.group
                    : disciplines(c)}{" "}
                  · {c.credits < 0 ? "학점 확인" : c.credits + "학점" + (creditYear ? " (요람 기준)" : "")} ·{" "}
                  {ref?.review || !program
                    ? "인정 확인 필요"
                    : c.category === "미분류"
                      ? "이수 구분 확인"
                      : c.category}{" "}
                  {ref?.passOnly && " · P/NP"}
                </div>
                <div className="catalog-meta">
                  <span>{status}</span>
                  {(hit ?? matched.get(c.code))?.alias && (
                    <span>
                      검색한 이름 · {(hit ?? matched.get(c.code))?.alias}
                    </span>
                  )}
                  {ref?.former && (
                    <span>이전 명칭 · {ref.former.join(", ")}</span>
                  )}
                  <a
                    className="catalog-link"
                    href={handbook}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    수강편람 <ExternalLink />
                  </a>
                  {c.code && school?.features.syllabus && (
                    <SyllabusButton code={c.code} />
                  )}
                  {c.code && (!supportsTeachers(c.code) || tagged[c.code]) && (
                    <button
                      type="button"
                      className="catalog-link"
                      onClick={() => setPaste(c)}
                    >
                      {supportsTeachers(c.code) ? "교수 미지정 태그" : tagged[c.code] ? "강의평 태그 수정" : "강의평 붙여넣기"}
                    </button>
                  )}
                  {ref?.aiName && (
                    <a
                      className="catalog-link"
                      href={aiSource}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      변경 명칭 <ExternalLink />
                    </a>
                  )}
                </div>
                {ref?.review && (
                  <small className="catalog-warning">
                    {reviewNote(c.code)}
                  </small>
                )}
                {(seen || reason || c.area) && (
                  <small className="block">
                    {seen
                      ? "이수 내역 또는 계획에 있음"
                      : (reason || c.area) + " 관련"}
                  </small>
                )}
                {supportsTeachers(c.code) && <InstructorReviews key={c.code} data={d} course={c} save={save} />}
                {options && c.code && (
                  <SectionSelect {...options} choose={choice=>selectSection(c.code,choice?.meeting.section)}/>
                )}
              </div>
              {s && (
                <button
                  className="btn"
                  disabled={included}
                  aria-label={c.name + (included ? " 추가됨" : " 추가")}
                  onClick={() =>
                    hit
                      ? pickSubject(c)
                      : save(
                          replace(d, {
                            ...p,
                            semesters: p.semesters.map((x) =>
                              x !== s
                                ? x
                                : {
                                    ...s,
                                    courses: [
                                      ...s.courses,
                                      {...assign(
                                        !!program ||
                                          c.category === "채플"
                                          ? c
                                          : {
                                              ...c,
                                              category: "미분류",
                                              area: undefined,
                                            },
                                        s,
                                      ),meeting:options?.selected},
                                    ],
                                  },
                            ),
                          }),
                          period(s) + "에 추가했습니다.",
                        )
                  }
                >
                  {included ? (
                    "추가됨"
                  ) : (
                    <>
                      <Plus />
                      추가
                    </>
                  )}
                </button>
              )}
            </div>
          );
        })}
        {rows.length > limit && (
          <button
            type="button"
            className="btn"
            onClick={() => showMore(limit + 40)}
          >
            더 보기 · {limit} / {rows.length}
          </button>
        )}
        {!rows.length && (
          <p className="muted py-6">
            일치하는 과목이 없습니다.{" "}
            <button className="catalog-link" onClick={clear}>
              전체 과목 보기
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
