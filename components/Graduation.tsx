"use client";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  GraduationCap,
} from "lucide-react";
import { Head, Bar } from "@/components/ui";
import { NoticeError, dday } from "@/components/Campus";
import { useNotices } from "@/lib/use-notices";
import {
  gradSteps,
  gradTerms,
  graduationNotices,
  isDone,
  schedule,
  termLabel,
  type GradState,
  type GradTerm,
} from "@/lib/graduation";
import { graduationSchema } from "@/lib/cloudData";
import type { Data } from "@/lib/types";
import "./graduation.css";

const KEY = "makhakgi.graduation";

/** 졸업 체크리스트: 학점 요건 요약 + 졸업 절차 + 졸업 관련 공지. */
export function Graduation({
  data,
  go,
  save,
  account,
}: {
  data: Data;
  go: (i: number) => void;
  save: (data: Data) => boolean;
  account: boolean;
}) {
  const [legacy] = useState(() => {
    try {
      const v = graduationSchema.parse(
        JSON.parse(localStorage.getItem(KEY) || "null"),
      );
      if (v.term || v.english || Object.keys(v.done).length) return v;
    } catch {}
  });
  const [failed, setFailed] = useState(false);
  const state: GradState = data.graduation ?? { done: {} };
  function setState(update: (s: GradState) => GradState) {
    setFailed(!save({ ...data, graduation: update(state) }));
  }
  const terms = gradTerms();
  const term = state.term && terms.includes(state.term) ? state.term : terms[0];
  const steps = useMemo(
    () => gradSteps(data, { ...state, term }),
    [data, state, term],
  );
  const done = steps.filter((s) => isDone(s, state)).length;
  const when = schedule(term);
  const { notices, error, refresh } = useNotices();
  const related = graduationNotices(notices).slice(0, 6);
  const toggle = (id: string) =>
    setState((s) => ({ ...s, done: { ...s.done, [id]: !s.done[id] } }));
  const english = state.english ?? { test: "", score: "", date: "" };
  const setEnglish = (patch: Partial<typeof english>) =>
    setState((s) => ({ ...s, english: { ...english, ...patch } }));

  return (
    <div className="graduation stack">
      {failed && (
        <p role="alert" className="hint warning">
          저장 상태를 확인한 뒤 다시 시도해 주세요.
        </p>
      )}
      {!data.graduation && legacy && (
        <div className="hint split wrap">
          이 기기에 예전 체크리스트가 있어요. 영어 성적도 함께 가져옵니다.
          <button className="btn" onClick={() => setState(() => legacy)}>
            이전 기록 가져오기
          </button>
        </div>
      )}
      <section className="panel grad-hero">
        <div className="row grad-hero-top">
          <GraduationCap size={22} />
          <div className="flex-1">
            <h2>
              {done}/{steps.length} 완료
            </h2>
            <p className="muted small">
              {data.profile.department} {data.profile.year}학번 ·{" "}
              {data.profile.track} · 마지막 학기 {when.lastTerm}
            </p>
          </div>
          <label className="grad-term">
            졸업 예정
            <select
              value={term}
              onChange={(e) =>
                setState((s) => ({ ...s, term: e.target.value as GradTerm }))
              }
            >
              {terms.map((t) => (
                <option key={t} value={t}>
                  {termLabel(t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Bar value={done} max={steps.length} green={done === steps.length} />
      </section>

      <section className="panel">
        <Head title="해야 할 일" />
        <ul className="grad-steps">
          {steps.map((s) => {
            const ok = isDone(s, state);
            const manual = s.auto === undefined;
            return (
              <li key={s.id} className={ok ? "done" : ""}>
                {manual ? (
                  <button
                    className="grad-check"
                    aria-pressed={ok}
                    aria-label={s.title + (ok ? " 완료 해제" : " 완료로 표시")}
                    onClick={() => toggle(s.id)}
                  >
                    {ok ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                  </button>
                ) : (
                  <span
                    className="grad-check auto"
                    role="img"
                    title="이수 과목으로 자동 판정"
                    aria-label={ok ? "충족" : "미충족"}
                  >
                    {ok ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                  </span>
                )}
                <div className="grad-body">
                  <div className="row wrap grad-title">
                    <b>{s.title}</b>
                    {!manual && <i className="topic">자동</i>}
                    {s.optional && <i className="topic">해당 시</i>}
                    {s.when && <small className="grad-when">{s.when}</small>}
                  </div>
                  <p className="muted small">{s.detail}</p>
                  {s.id === "credits" && (
                    <button className="btn grad-link" onClick={() => go(1)}>
                      졸업요건 자세히
                    </button>
                  )}
                  {s.id === "english" && (
                    <div className="row wrap grad-english">
                      <input
                        aria-label="시험 이름"
                        maxLength={100}
                        placeholder="TOEIC"
                        value={english.test}
                        onChange={(e) => setEnglish({ test: e.target.value })}
                      />
                      <input
                        aria-label="점수"
                        maxLength={60}
                        placeholder="점수"
                        value={english.score}
                        onChange={(e) => setEnglish({ score: e.target.value })}
                      />
                      <input
                        aria-label="응시일"
                        type="date"
                        value={english.date}
                        onChange={(e) => setEnglish({ date: e.target.value })}
                      />
                    </div>
                  )}
                  {s.link && (
                    <a
                      className="more-link"
                      href={s.link.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {s.link.label} <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="muted small">
          날짜는 예년 학사 일정 기준이에요. 정확한 기간은 아래 공지와 학사
          일정에서 확인하세요. 체크 상태와 영어 성적은{" "}
          {account ? "계정과 동기화됩니다." : "이 기기에 저장됩니다."}
        </p>
      </section>

      <section className="panel">
        <Head title="졸업 관련 공지" />
        {error && !notices.length ? (
          <NoticeError error={error} retry={() => refresh(true)} />
        ) : related.length ? (
          <ul className="notice-list">
            {related.map(({ n, next }) => (
              <li key={n.id}>
                <a
                  href={n.url}
                  target="_blank"
                  rel="noreferrer"
                  className="notice-row"
                >
                  <span className="notice-main">
                    <b>{n.title}</b>
                    <small>
                      {n.publisher} ·{" "}
                      {n.published.slice(5, 10).replace("-", ".")}
                    </small>
                  </span>
                  {next && (
                    <span className={"dday" + (next.left <= 3 ? " soon" : "")}>
                      {dday(next.left)}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">최근 공지에 졸업 관련 글이 없어요.</p>
        )}
      </section>
    </div>
  );
}
