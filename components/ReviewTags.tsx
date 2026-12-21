"use client";
// 강의평 붙여넣기: the owner copies 강의평 they read themselves (for example on
// Everytime) and pastes them here. Nothing is fetched from review sites.
import { useMemo, useState } from "react";
import { ClipboardPaste, Sparkles, Trash2 } from "lucide-react";
import {
  attendanceKinds,
  chipsFor,
  examCounts,
  gradingLevels,
  guessCourse,
  homeworkLevels,
  readReviews,
  teamLevels,
  videoInfo,
  type CourseTags,
} from "@/lib/course-tags";
import { useAccess } from "@/lib/access-context";
import type { Data, Subject } from "@/lib/types";
import { Button, Modal } from "./ui";
import "./review-tags.css";

export function TagChips({ code, tags }: { code: string; tags?: CourseTags }) {
  const chips = chipsFor(tags, videoInfo(code));
  if (!chips.length && tags?.rating == null) return null;
  return (
    <span className="tag-chips">
      {chips.map((c) => (
        <span key={c.label} className={"tag-chip " + c.tone}>
          {c.label}
        </span>
      ))}
      {tags?.rating != null && (
        <span className="tag-rating">★ {tags.rating.toFixed(2)}</span>
      )}
    </span>
  );
}

export const fields = [
  ["homework", "과제", homeworkLevels],
  ["team", "조모임·팀플", teamLevels],
  ["grading", "학점 비율", gradingLevels],
  ["attendance", "출결", attendanceKinds],
  ["exams", "시험 횟수", examCounts],
] as const;

export function ReviewPaste({
  data,
  subjects,
  initial,
  save,
  close,
}: {
  data: Data;
  subjects: Subject[];
  initial?: Subject;
  save: (d: Data, msg: string) => void;
  close: () => void;
}) {
  const access = useAccess();
  const [text, setText] = useState("");
  const [chosen, choose] = useState(initial?.code ?? "");
  const [find, setFind] = useState("");
  const [tags, setTags] = useState<CourseTags | undefined>(
    initial ? data.reviewTags?.[initial.code] : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const guesses = useMemo(
    () =>
      initial || !text.trim() ? [] : guessCourse(text, subjects).slice(0, 8),
    [text, subjects, initial],
  );
  const found = useMemo(() => {
    const q = find.replace(/\s+/g, "").toUpperCase();
    if (!q) return [];
    return subjects
      .filter(
        (s) =>
          s.code.includes(q) ||
          s.name.replace(/\s+/g, "").toUpperCase().includes(q),
      )
      .slice(0, 8);
  }, [find, subjects]);
  const course =
    initial ??
    subjects.find((s) => s.code === chosen) ??
    (chosen ? undefined : guesses[0]);
  const options = [...guesses, ...found].filter(
    (s, i, all) => all.findIndex((x) => x.code === s.code) === i,
  );

  async function analyze() {
    if (!course || !text.trim()) return;
    setBusy(true);
    setNote("");
    const body = text.slice(0, 30000);
    try {
      const out = await access.pro<{ tags: CourseTags }>({
        action: "reviewTags",
        text: body,
        code: course.code,
        name: course.name,
      });
      setTags(out.tags);
    } catch {
      setTags(readReviews(body, course));
      setNote("서버에 연결하지 못해 이 기기에서 규칙으로 정리했어요.");
    } finally {
      setBusy(false);
    }
  }
  function store() {
    if (!tags || !course) return;
    save(
      {
        ...data,
        reviewTags: {
          ...data.reviewTags,
          [course.code]: { ...tags, code: course.code, name: course.name },
        },
      },
      course.name + " 강의평 태그를 저장했습니다.",
    );
    close();
  }
  function remove() {
    if (!course) return;
    const next = { ...data.reviewTags };
    delete next[course.code];
    save({ ...data, reviewTags: next }, course.name + " 태그를 지웠습니다.");
    close();
  }
  const edit = (patch: Partial<CourseTags>) =>
    setTags((t) => (t ? { ...t, ...patch } : t));

  return (
    <Modal title="강의평 붙여넣기" close={close} wide>
      <div className="stack review-paste">
        <label className="stack">
          <span>
            강의평 텍스트{" "}
            <small className="muted">
              강의평 화면을 전체 선택(Ctrl+A)해 복사한 뒤 붙여 넣으세요. 원문은
              저장하지 않고 태그만 남겨요.
            </small>
          </span>
          <textarea
            aria-label="강의평 텍스트"
            rows={9}
            maxLength={30000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              "예)\n자료구조\n과제 보통\n조모임 없음\n학점 비율 학점느님\n출결 전자출결\n시험 횟수 두 번\n설명을 정말 잘해 주시고 학점도 잘 주세요."
            }
          />
        </label>
        {initial ? (
          <p>
            과목 <b>{initial.name}</b>{" "}
            <small className="muted">{initial.code}</small>
          </p>
        ) : (
          <div className="row wrap review-course">
            <label>
              과목
              <select
                aria-label="강의평 과목"
                value={course?.code ?? ""}
                onChange={(e) => choose(e.target.value)}
              >
                {!options.length && (
                  <option value="">과목을 찾아 주세요</option>
                )}
                {options.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} · {s.code} · {s.category}
                  </option>
                ))}
              </select>
            </label>
            <input
              aria-label="과목 찾기"
              placeholder="자동으로 못 찾으면 과목명·학정번호 입력"
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                choose("");
              }}
            />
            {!!guesses.length && !find && (
              <small className="muted">붙여 넣은 글에서 과목을 찾았어요.</small>
            )}
          </div>
        )}
        <div className="row wrap">
          <Button
            type="button"
            disabled={busy || !course || !text.trim()}
            onClick={analyze}
          >
            <Sparkles />
            {busy ? "분석 중…" : "태그 뽑기"}
          </Button>
          {initial && data.reviewTags?.[initial.code] && (
            <button type="button" className="btn" onClick={remove}>
              <Trash2 />
              태그 지우기
            </button>
          )}
        </div>
        {note && <p className="warning">{note}</p>}
        {tags && course && (
          <section className="panel stack review-result" aria-label="분석 결과">
            <div className="split wrap">
              <b>{course.name}</b>
              <small className="muted">
                {tags.source === "ai" ? "AI 분석" : "규칙 분석"} · 강의평{" "}
                {tags.reviews}개
                {tags.rating != null && " · 평점 " + tags.rating.toFixed(2)}
              </small>
            </div>
            <TagChips code={course.code} tags={tags} />
            {tags.summary && <p>{tags.summary}</p>}
            <div className="row wrap">
              {(
                [
                  ["honey", "꿀강"],
                  ["great", "명강"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="row">
                  <input
                    type="checkbox"
                    checked={tags[key]}
                    onChange={(e) => edit({ [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="review-fields">
              {fields.map(([key, label, values]) => (
                <label key={key}>
                  {label}
                  <select
                    value={tags[key] ?? ""}
                    onChange={(e) =>
                      edit({
                        [key]: e.target.value || null,
                      } as Partial<CourseTags>)
                    }
                  >
                    <option value="">모름</option>
                    {values.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <Button type="button" onClick={store}>
              태그 저장
            </Button>
          </section>
        )}
      </div>
    </Modal>
  );
}

/** Opens the paste dialog; shared by 과목 탐색's toolbar. */
export function PasteButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn" type="button" onClick={onClick}>
      <ClipboardPaste />
      강의평 붙여넣기
    </button>
  );
}
