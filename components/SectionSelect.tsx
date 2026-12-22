"use client";
import {useMemo,useState} from "react";
import {type Course, type Semester} from "@/lib/types";
import {normalCode} from "@/lib/import";
import {plannedSection,offeredTerms,scheduleFor,sectionChoices,type Meeting} from "@/lib/timetable";
import {useNoticeFeed} from "./TimePlan";
import {modeLabel,sectionMode} from "@/lib/course-tags";
import {instructorOf} from "@/lib/instructors";
import {SyllabusButton} from "./Syllabus";
import "./section-select.css";

export function useSections(term?: Pick<Semester,"year"|"term">,actualOnly=false) {
  const {rows} = useNoticeFeed();
  const year=term?.year, name=term?.term;
  return useMemo(()=>year && name ? scheduleFor(year,name,{mode:actualOnly?"only":"practice",notices:rows,weekend:true}) : undefined,[year,name,actualOnly,rows]);
}

type Choices = ReturnType<typeof sectionChoices>;
// 분반이 없을 때 다른 학기에 열린 기록이 있으면 함께 알려 준다.
function emptyNote(code:string,term?:string) {
  if (!code) return "학정번호를 입력하면 분반을 선택할 수 있습니다.";
  const other=[...offeredTerms(code)].filter(([t])=>t!==term).sort();
  const lead=term ? term+"에는 선택 가능한 분반이 없습니다." : "시간 정보가 있는 분반이 없습니다.";
  return other.length ? lead+" "+other.map(([t,n])=>t+" "+n+"분반").join(" · ")+" 개설 예정입니다." : lead;
}
export function SectionSelect({choices,code,credits,selected,choose,simulation,term,unassigned=false}:{
  choices:Choices;code:string;credits:number;selected?:Meeting;
  choose:(choice?:Choices[number])=>void;simulation?:boolean;term?:string;unassigned?:boolean;
}) {
  if (!choices.length && !selected)
    return <small className="section-empty muted">{emptyNote(code,term)}</small>;
  const first=choices[0]?.meeting;
  const available=choices.filter(x=>!x.conflict && (credits<0 || x.credits<0 || x.credits===credits));
  const label=(m:Meeting)=>{const mode=sectionMode(m.sourceTerm,m.section);const row=plannedSection(m);return m.section+(instructorOf(m) ? " · "+instructorOf(m) : "")+" · "+m.time+" · "+m.campus+(row?.creditYear ? " · 요람 "+row.credits+"학점" : "")+(row?.conflict ? " · 출처 불일치" : "")+(mode&&mode!=="A1"?" · "+modeLabel[mode]:"");};
  return <label className="section-choice">
    <span>분반 선택 · {simulation && first ? first.sourceTerm+" 기준 모의" : first?.source ?? "해당 학기"} · {available.length}/{choices.length}개 선택 가능</span>
    <select aria-label={code+" 분반 선택"} value={selected?.section ?? ""} onChange={e=>{
      const option=available.find(x=>x.meeting.section===e.target.value);
      if(!e.target.value || option) choose(option);
    }}>
      <option value="">분반 미지정</option>
      {selected && !choices.some(x=>x.meeting.section===selected.section) && <option value={selected.section}>{label(selected)} · 저장된 분반</option>}
      {choices.map(x=><option key={x.meeting.section} value={x.meeting.section} disabled={!available.includes(x)}>
        {label(x.meeting)}{x.credits < 0 ? " · 학점 직접 입력" : credits!==x.credits ? " · "+x.credits+"학점" : ""}{x.conflict ? " · "+x.conflict+" 겹침" : credits>=0 && x.credits>=0 && credits!==x.credits ? " · 학점 불일치" : ""}
      </option>)}
    </select>
    {selected && <small>{selected.time} · {selected.campus} · {selected.sourceTerm} {selected.source}</small>}
    {selected && plannedSection(selected)?.manual && <small className="warning">
      {plannedSection(selected)?.conflict && "출처별 시간이 다릅니다. "}
      {selected.time.includes(":") && "시간표는 해당 시간에 걸치는 교시를 모두 표시합니다. "}
      {plannedSection(selected)?.credits == null && "학점을 직접 확인해 입력하세요."}
    </small>}
    {unassigned && <small className="warning">미배정 과목은 시간 검사에서 제외됩니다.</small>}
  </label>
}

export function CourseSection({c,others,change}:{
  c:Course; others:Course[];change:(patch:Partial<Course>)=>void;
}) {
  const schedule=useSections(c);
  const code=normalCode(c.code);
  const choices=sectionChoices(schedule,code,others.filter(x=>x.year===c.year && x.term===c.term && x.id!==c.id));
  return <SectionSelect choices={choices} code={code} credits={c.credits} selected={c.meeting}
    choose={x=>change({meeting:x?.meeting,credits:x && x.credits>=0 ? x.credits : c.credits})}/>;
}

export function ChangeSection({s,c,apply}:{s:Semester;c:Course;apply:(m?:Meeting)=>void}) {
  const schedule=useSections(s);
  const [selected,set]=useState(c.meeting);
  const others=s.courses.filter(x=>x.id!==c.id);
  const choices=sectionChoices(schedule,c.code,others);
  const current=choices.find(x=>x.meeting.section===selected?.section && x.meeting.sourceTerm===selected?.sourceTerm && x.meeting.time===selected?.time && x.meeting.campus===selected?.campus && (x.credits<0 || x.credits===c.credits) && !x.conflict);
  return <div className="stack">
    <strong>{s.year}년 {s.term} · {c.name}</strong>
    <SyllabusButton code={c.code}/>
    <SectionSelect choices={choices} code={c.code} credits={c.credits} selected={selected}
      choose={x=>set(x?.meeting)} simulation={schedule?.simulation} unassigned={others.some(x=>!x.meeting)}/>
    <button className="btn primary" disabled={selected===c.meeting || (!!selected && !current)} onClick={()=>apply(current?.meeting)}>
      {selected ? "분반 저장" : "분반 해제"}
    </button>
  </div>
}
