"use client";
import { useState } from "react";
import { ArrowLeft, Check, Sparkles } from "lucide-react";
import { activePlan, period, sum } from "@/lib/academic";
import {
  creditMix,
  liberalGoal,
  firstTerm,
  openRequirements,
  type Options,
} from "@/lib/recommender";
import { termKey, type Data, type Plan, type Subject } from "@/lib/types";
import { Modal, Button } from "./ui";
import { programFields } from "@/lib/program-model";
import "./auto.css";
import { TimePlan, useNoticeFeed, Week, weekSummary } from "./TimePlan";
import { meetingText } from "@/lib/timetable";
import { useAccess } from "@/lib/access-context";
import type { Draft } from "@/lib/server/design";
import { schoolOf } from "@/lib/schools";
import {
  preferenceLabel,
  tagPreferences,
  type TagPreference,
} from "@/lib/course-tags";

function InterestPicker({
  legend,
  hint,
  value,
  onChange,
}: {
  legend: string;
  hint: string;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>
        {legend} <small className="muted">최대 3개 · {hint}</small>
      </legend>
      <div className="row wrap ai-interests">
        {programFields.map((f) => {
          const on = value.includes(f);
          return (
            <button
              key={f}
              type="button"
              className="btn"
              aria-pressed={on}
              disabled={!on && value.length === 3}
              onClick={() =>
                onChange(on ? value.filter((x) => x !== f) : [...value, f])
              }
            >
              {on && <Check />}
              {f}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SemesterMix({ courses }: { courses: Subject[] }) {
  const { majorCredits, liberalCredits, other } = creditMix(courses);
  if (!courses.length) return null;
  return (
    <div className="ai-mix">
      <span>전공 {majorCredits}학점</span>
      <span>교양 {liberalCredits}학점</span>
      {other > 0 && <span>기타 {other}학점</span>}
    </div>
  );
}

export function AutoPlan({
  data,
  create,
  close,
}: {
  data: Data;
  create: (plan: Plan) => void;
  close: () => void;
}) {
  const existing = activePlan(data);
  const feed = useNoticeFeed();
  const extend = existing.semesters.length > 0;
  const last = [...existing.semesters].sort(
    (a, b) => termKey(b) - termKey(a),
  )[0];
  const [config, set] = useState<Options>({
    start: firstTerm(data, extend),
    limit: 18,
    count: 2,
    interests: [],
    liberalInterests: [],
    extend,
    useGrades: false,
    timetable: { mode: "practice", campus: "auto", style: "balanced" },
  });
  const [, redraw] = useState(0);
  const [drafts, showDrafts] = useState<Draft[]>();
  const [pick, choose] = useState(0);
  const preview = drafts?.[pick];
  const show = (next?: Draft[]) => {
    choose(0);
    showDrafts(next);
  };
  const [err, fail] = useState("");
  const [busy, loading] = useState(false);
  const change = (patch: Partial<Options>) => {
    fail("");
    set({ ...config, ...patch });
  };
  const access = useAccess();
  async function run() {
    loading(true);
    fail("");
    try {
      // Designed on the server, which checks the sign-in itself.
      const { drafts: list } = await access.pro<{ drafts: Draft[] }>({
        action: "design",
        data,
        options: {
          ...config,
          timetable: { ...config.timetable!, notices: feed.rows },
        },
      });
      // JSON drops shared references: the shown semesters must be the plan's
      // own objects so a chosen timetable option is saved with the plan.
      for (const d of list)
        d.chosen = d.chosen.map(
          (s) => d.plan.semesters.find((x) => x.id === s.id) ?? s,
        );
      const result = list[0];
      if (!result?.chosen.length)
        fail(
          openRequirements(result.results).length
            ? result.scheduleNotes.join(" / ") ||
                "해당 학기에 조건을 만족하는 과목이 없습니다. 학기 수 또는 학점 한도를 조정하세요."
            : "현재 기록과 계획으로 검증된 요건을 모두 채웠습니다. 확인 필요 항목을 따로 검토하세요.",
        );
      else show(list);
    } catch (e) {
      fail(e instanceof Error ? e.message : "추천을 계산할 수 없습니다.");
    } finally {
      loading(false);
    }
  }
  const total = preview?.results.find((r) => r.id === "total");
  return (
    <Modal
      key={preview ? "preview" : "config"}
      title="AI 수강 설계"
      close={close}
    >
      {!preview ? (
        <form
          className="stack ai-form"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <p className="muted">
            {data.profile.department} · {data.profile.year}학번의 남은 요건을
            기준으로 추천합니다.
          </p>
          {extend && (
            <label className="row">
              <input
                type="checkbox"
                checked={config.extend}
                onChange={(e) =>
                  change({
                    extend: e.target.checked,
                    fillLast: false,
                    start: firstTerm(data, e.target.checked),
                  })
                }
              />
              현재 계획을 유지하고 다음 학기부터 설계
            </label>
          )}
          {config.extend &&
            last &&
            !last.leave &&
            last.courses.length > 0 &&
            ["1학기", "2학기"].includes(last.term) && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={!!config.fillLast}
                  onChange={(e) =>
                    change({
                      fillLast: e.target.checked,
                      start: e.target.checked
                        ? { year: last.year, term: last.term }
                        : firstTerm(data, true),
                      limit: e.target.checked
                        ? Math.min(24, Math.max(3, last.limit))
                        : config.limit,
                    })
                  }
                />
                {period(last)} 기존 과목을 고정하고 빈 시간부터 채우기
              </label>
            )}
          <div className="ai-grid">
            <label>
              시작 연도
              <input
                type="number"
                min="1900"
                disabled={config.fillLast}
                max="2195"
                required
                value={config.start.year || ""}
                onChange={(e) =>
                  change({ start: { ...config.start, year: +e.target.value } })
                }
              />
            </label>
            <label>
              시작 학기
              <select
                value={config.start.term}
                disabled={config.fillLast}
                onChange={(e) =>
                  change({ start: { ...config.start, term: e.target.value } })
                }
              >
                <option>1학기</option>
                <option>2학기</option>
              </select>
            </label>
            <label>
              설계 기간
              <select
                value={config.count}
                onChange={(e) => change({ count: +e.target.value })}
              >
                {[1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}개 정규학기
                  </option>
                ))}
              </select>
            </label>
            <label>
              학기당 최대 학점
              <input
                type="number"
                min={3}
                max={24}
                step={0.5}
                required
                value={config.limit || ""}
                onChange={(e) => {
                  const limit = +e.target.value;
                  change({
                    limit,
                    liberalTarget:
                      config.liberalTarget && config.liberalTarget > limit - 3
                        ? undefined
                        : config.liberalTarget,
                  });
                }}
              />
            </label>
          </div>
          <div>
            <label>
              학기당 교양 목표
              <select
                value={config.liberalTarget ?? "auto"}
                onChange={(e) =>
                  change({
                    liberalTarget:
                      e.target.value === "auto"
                        ? undefined
                        : (Number(e.target.value) as Options["liberalTarget"]),
                  })
                }
              >
                <option value="auto">
                  자동 · {liberalGoal(config.limit)}학점 내외
                </option>
                {[3, 6, 9].map((n) => (
                  <option key={n} value={n} disabled={n > config.limit - 3}>
                    {n}학점 내외
                  </option>
                ))}
              </select>
            </label>
            <small className="muted block">
              미이수 교양 영역을 먼저 채우고 전공 필수와 남은 학점에 맞춰
              조정합니다. 채플·RC는 기타로 표시합니다.
            </small>
          </div>
          {schoolOf(data.profile)?.features.sections && (
            <TimePlan
              config={config}
              feed={feed}
              onChange={(timetable) => change({ timetable })}
            />
          )}
          <InterestPicker
            legend="전공 관심 분야"
            hint="전공선택 순서에 반영"
            value={config.interests}
            onChange={(interests) => change({ interests })}
          />
          <InterestPicker
            legend="교양 관심 분야"
            hint="교양 과목 순서에 반영"
            value={config.liberalInterests ?? []}
            onChange={(liberalInterests) => change({ liberalInterests })}
          />
          <fieldset>
            <legend>
              수업 스타일 선호{" "}
              <small className="muted">
                강의평 태그{" "}
                {new Set([...Object.keys(data.reviewTags ?? {}), ...Object.keys(data.instructorTags ?? {})]).size}과목 · 동강은 2027-1학기 개설 예정 자료 기준
              </small>
            </legend>
            <div className="row wrap ai-interests">
              {tagPreferences.map((t) => {
                const value = config.tagPreferences ?? [];
                const on = value.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    className="btn"
                    aria-pressed={on}
                    onClick={() =>
                      change({
                        tagPreferences: on
                          ? value.filter((x) => x !== t)
                          : [...value, t as TagPreference],
                      })
                    }
                  >
                    {on && <Check />}
                    {preferenceLabel[t]}
                  </button>
                );
              })}
            </div>
            <small className="muted block">
              과목 탐색에서 강의평을 붙여 넣은 과목만 꿀강·명강·과제·출석이
              반영됩니다. 졸업요건과 시간 조건을 채우는 과목 안에서 순서만
              바꿉니다.
            </small>
          </fieldset>
          {data.courses.length > 0 && (
            <label className="row">
              <input
                type="checkbox"
                checked={config.useGrades}
                onChange={(e) => change({ useGrades: e.target.checked })}
              />
              성적이 좋은 과목과 비슷한 과목 우선 추천
            </label>
          )}
          <small className="muted">
            학점이 확인된 과목만 사용합니다. 필수 과목은 그대로 두고 나머지
            과목을 바꾼 시안을 최대 3개까지 함께 보여 줍니다.
          </small>
          {err && (
            <p role="alert" className="warning">
              {err}
            </p>
          )}
          <Button disabled={busy}>
            <Sparkles />
            {busy ? "분석 중…" : "추천 계획 미리보기"}
          </Button>
        </form>
      ) : (
        <div className="stack">
          {drafts!.length > 1 && (
            <div className="draft-tabs" role="tablist" aria-label="계획 시안">
              {drafts!.map((d, n) => (
                <button
                  key={d.plan.id}
                  type="button"
                  role="tab"
                  className="btn"
                  aria-selected={n === pick}
                  onClick={() => choose(n)}
                >
                  {d.label}
                  {n > 0 && <small>{d.changed}과목 다름</small>}
                </button>
              ))}
            </div>
          )}
          <div className="hint">
            <small>
              {data.profile.year}학번 · {data.profile.department} ·{" "}
              {data.profile.track}
            </small>
            <h3>
              계획 반영 시 {total?.current} / {total?.required}학점
            </h3>
            <p>
              미충족 {openRequirements(preview.results).length}개 · 확인 필요{" "}
              {preview.results.filter((r) => !r.verified).length}개
            </p>
          </div>
          {preview.scheduleNotes.map((note) => (
            <small key={note} className="warning">
              {note}
            </small>
          ))}
          {preview.chosen.map((s) => (
            <section key={s.id}>
              <div className="split">
                <h3>{period(s)}</h3>
                <b>{sum(s.courses)}학점</b>
              </div>
              <SemesterMix courses={s.courses} />
              <Week s={s} />
              {(preview.alternatives[s.id]?.length ?? 0) > 1 && (
                <div
                  className="week-options"
                  role="group"
                  aria-label={period(s) + " 시간표 후보"}
                >
                  <small className="muted">같은 과목, 다른 분반 조합</small>
                  {preview.alternatives[s.id].map((week, n) => {
                    const on = s.courses.every(
                      (c, j) =>
                        c.meeting?.section === week.meetings[j]?.section,
                    );
                    return (
                      <button
                        key={n}
                        type="button"
                        className="btn"
                        aria-pressed={on}
                        title={weekSummary(week.meetings)}
                        onClick={() => {
                          // Courses are shared with preview.plan, so the saved
                          // plan keeps whichever week is shown.
                          s.courses = s.courses.map((c, j) => ({
                            ...c,
                            meeting: week.meetings[j],
                          }));
                          redraw((x) => x + 1);
                        }}
                      >
                        {n ? "후보 " + (n + 1) : "추천"}
                      </button>
                    );
                  })}
                </div>
              )}
              {creditMix(s.courses).liberalCredits <
                liberalGoal(config.limit, config.liberalTarget) && (
                <small className="muted block">
                  남은 요건과 후보를 고려해 교양을 목표보다 적게 담았습니다.
                </small>
              )}
              {creditMix(s.courses).majorCredits === 0 && (
                <small className="muted block">
                  이 학기에 조건에 맞는 전공 추천이 없습니다.
                </small>
              )}
              {s.courses.map((c) => (
                <div className="split ai-result" key={c.id}>
                  <span>
                    {c.name}
                    <small className="muted block">
                      {meetingText(c) || c.code} · {preview.reasons[c.id]}
                    </small>
                  </span>
                  <span>{c.credits}학점</span>
                </div>
              ))}
            </section>
          ))}
          <div className="muted">
            {openRequirements(preview.results).length > 0 && (
              <p>
                남은 요건 ·{" "}
                {openRequirements(preview.results)
                  .map((r) => r.title)
                  .join(", ")}
              </p>
            )}
          </div>
          {preview.review.length > 0 && (
            <section className="hint">
              <h3>학점 확인 후 추가할 교양 후보</h3>
              <small>
                학점이 확인되지 않아 계획에서 뺐습니다. 수강편람 확인 후 직접
                추가하세요.
              </small>
              {preview.review.map((c) => (
                <div key={c.code} className="ai-result">
                  {c.name}
                  <small className="muted block">
                    {c.code} · {c.area}
                  </small>
                </div>
              ))}
            </section>
          )}
          <small className="muted">
            전공 구분은 교과과정표로 추정하며 복수전공은 제1전공 기준입니다.
            수강 자격, 정원, 캠퍼스 간 이동은 수강편람에서 확인하세요.
          </small>
          <div className="split">
            <Button variant="outline" onClick={() => show(undefined)}>
              <ArrowLeft />
              조건 수정
            </Button>
            <Button onClick={() => create(preview.plan)}>
              새 계획으로 저장
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
