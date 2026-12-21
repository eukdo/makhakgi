"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Modal } from "./ui";
import { fields } from "./ReviewTags";
import { instructors, parseSummary, teacherName, withInstructor } from "@/lib/instructors";
import type { CourseTags } from "@/lib/course-tags";
import type { Data, Subject } from "@/lib/types";

type Props = {
  data: Data;
  course: Subject;
  save: (d: Data, message: string) => void;
};

export function InstructorReviews({ data, course, save }: Props) {
  const rows = instructors(course.code, data.instructorTags?.[course.code]);
  const [expanded, expand] = useState(false);
  const [editing, edit] = useState<string>();
  const saved = rows.filter(r => r.tags);
  rows.sort((a,b) => Number(!!b.tags) - Number(!!a.tags));
  return (
    <details className="teacher-reviews" onToggle={e=>expand(e.currentTarget.open)}>
      <summary>
        교수별 강의평 {saved.length > 0 && <span>{saved.length}명 저장</span>}
        <small>{rows.slice(0, 3).map(r => r.name).join(" · ")}
          {rows.length > 3 && " 외 " + (rows.length-3) + "명"}</small>
      </summary>
      {expanded && <>
      <div className="row wrap">
        <a className="catalog-link" target="_blank" rel="noopener noreferrer"
          href={"https://everytime.kr/lecture/search?keyword=" + encodeURIComponent(course.name) + "&condition=name"}>
          에브리타임에서 과목 검색 <ExternalLink size={13} />
        </a>
        <button className="catalog-link" type="button" onClick={() => edit("")}>+ 교수 직접 추가</button>
      </div>
      {rows.length ? (
        <div className="teacher-scroll">
          <table aria-label={course.name + " 교수별 비교"}>
            <thead><tr>{["교수 · 분반","평점","과제","팀플","학점","출결","시험","태그"].map(k => <th key={k}>{k}</th>)}</tr></thead>
            <tbody>{rows.map(({name, sections, tags}) => (
              <tr key={name} className={tags ? "has-tags" : ""}>
                <th scope="row">{name}<small>{sections.length ? sections.join(", ") + "반" : "직접 추가"}</small></th>
                <td className="teacher-rating">{tags?.rating?.toFixed(2) ?? "—"}{!!tags?.reviews && <small>{tags.reviews}개</small>}</td>
                {fields.map(([k, label]) => <td className="teacher-stat" data-label={label.split("·")[0]} data-empty={!tags?.[k]} key={k}>{tags?.[k] ?? "—"}</td>)}
                <td className="teacher-edit"><button type="button" className="catalog-link" aria-label={name + " 태그 " + (tags ? "수정" : "입력")}
                  onClick={() => edit(name)}>{tags ? "수정" : "입력"}</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <small>담당 교수가 확인되지 않았어요. 교수 이름을 직접 추가하세요.</small>}
      {data.reviewTags?.[course.code] && <small>과목에 저장한 기존 태그는 교수 미지정입니다.</small>}
      {editing !== undefined && <TeacherEditor data={data} course={course} save={save}
        initial={editing} close={() => edit(undefined)} />}
      </>}
    </details>
  );
}

function TeacherEditor({ data, course, save, initial, close }: Props & {initial:string; close:()=>void}) {
  const [name, setName] = useState(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const existing = data.instructorTags?.[course.code]?.[initial];
  const [tags, setTags] = useState<CourseTags>(() => existing ?? parseSummary("", course));
  const patch = (value: Partial<CourseTags>) => { setError(""); setTags(prev => ({...prev, ...value})); };
  function store(remove = false) {
    if (!teacherName.safeParse(name).success) return setError("교수 이름을 확인하세요.");
    if (!initial && Object.hasOwn(data.instructorTags?.[course.code] ?? {}, name.trim()))
      return setError("이미 있는 교수입니다. 비교표에서 수정하세요.");
    save(withInstructor(data, course.code, name, remove ? undefined : {...tags, updated: new Date().toISOString()}),
      name.trim() + " 교수님 태그를 " + (remove ? "삭제했습니다." : "저장했습니다."));
    close();
  }
  function preview(text: string) {
    const instructor = text.match(/(?:^|\n)교수명[\s:：]+([^\n]+)/)?.[1].trim();
    if (instructor && teacherName.safeParse(instructor).success) {
      if (initial && instructor !== initial) return setError("선택한 교수와 요약 표의 교수가 다릅니다.");
      if (!initial && !name.trim()) setName(instructor);
    }
    const parsed = parseSummary(text, course);
    if (parsed.rating == null && !fields.some(([k]) => parsed[k]))
      return setError("인식한 항목이 없어요. 아래에서 직접 선택하세요.");
    setTags(parsed);

    setError("");
  }
  return (
    <Modal title={course.name + " · " + (initial ? initial + " 교수" : "교수 추가")} close={close}>
      <div className="stack review-paste teacher-editor">
        {!initial && <label>교수 이름
          <input value={name} maxLength={50} onChange={e=>{setName(e.target.value);setError("");}} placeholder="이름 입력" />
        </label>}
        <label className="stack">
          <span>요약 표 붙여넣기</span>
          <textarea aria-label="교수별 요약 표" value="" maxLength={8000}
            onPaste={e=>{e.preventDefault(); preview(e.clipboardData.getData("text/plain").slice(0,8000));}}
            onChange={e=>{if(e.target.value) preview(e.target.value);}}
            placeholder="평점과 과제·팀플 비율을 복사해서 여기에 붙여 넣으세요." />
        </label>
        <div className="teacher-preview" aria-live="polite">
          {tags.rating != null && <b>★ {tags.rating.toFixed(2)}</b>}
          {!!tags.reviews && <small>{tags.reviews}개 평가</small>}
          {fields.map(([k,label]) => tags[k] && <span key={k}>{label.split("·")[0]} {tags[k]}</span>)}
          {tags.honey && <span>꿀강</span>}{tags.great && <span>명강</span>}
        </div>
        <details>
          <summary>직접 입력 · 수정</summary>
          <div className="review-fields">
          <label>평점 (5점 만점)<input type="number" min={0} max={5} step={0.01} value={tags.rating ?? ""}
            onChange={e=>patch({rating:e.target.value === "" ? null : Number(e.target.value)})} /></label>
          {fields.map(([key,label,options]) => <label key={key}>{label}
            <select value={tags[key] ?? ""} onChange={e=>patch({[key]:e.target.value || null})}>
              <option value="">미확인</option>
              {options.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>)}
        </div>
        <div className="row wrap">
          <label><input type="checkbox" checked={tags.honey} onChange={e=>patch({honey:e.target.checked})}/> 꿀강</label>
          <label><input type="checkbox" checked={tags.great} onChange={e=>patch({great:e.target.checked})}/> 명강</label>

        </div>
        </details>
        <small className="muted">붙여 넣은 글은 이 기기에서만 분석합니다. 저장한 태그만 백업·동기화됩니다.</small>
        {error && <p role="alert">{error}</p>}
        <div className="row wrap">
          <button type="button" className="btn primary" disabled={!name.trim() || !!error ||
            (tags.rating != null && (tags.rating < 0 || tags.rating > 5)) ||
            (tags.rating == null && !tags.honey && !tags.great && !fields.some(([k])=>tags[k]))}
            onClick={()=>store()}>교수별 태그 저장</button>
          {existing && <button type="button" className="btn" onClick={()=>confirmDelete ? store(true) : setConfirmDelete(true)}>{confirmDelete ? "삭제 확인" : "태그 삭제"}</button>}
        </div>
      </div>
    </Modal>
  );
}
