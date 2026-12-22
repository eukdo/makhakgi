"use client";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { handbook, offerings, type SectionRow } from "@/lib/timetable";
import { useNoticeFeed } from "./TimePlan";
import "./syllabus.css";

// The handbook encrypts its queries and sits behind a traffic queue, so we do
// not fetch syllabi ourselves: copy the code and open the official page instead.
export function SyllabusButton({ code }: { code: string }) {
  const [hint, setHint] = useState("");
  const id = code.trim().toUpperCase();
  if (!/^[A-Z]{2,5}\d{4}$/.test(id)) return null;
  return (
    <span className="syllabus-button">
      <a
        className="catalog-link"
        href={handbook}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={id + " 강의계획서 보기"}
        onClick={() => {
          navigator.clipboard?.writeText(id).then(
            () => setHint(id + " 복사됨 · 통합검색에 붙여넣으세요"),
            () => setHint("통합검색에 " + id + " 입력"),
          );
          if (!navigator.clipboard) setHint("통합검색에 " + id + " 입력");
        }}
      >
        강의계획서 <ExternalLink />
      </a>
      {hint && (
        <small className="muted" role="status">
          {hint}
        </small>
      )}
    </span>
  );
}

export function CourseInfo({
  code,
  name,
  notices,
  label,
  taken = false,
}: {
  code: string;
  name: string;
  notices: SectionRow[];
  label: string;
  taken?: boolean;
}) {
  const id = code.trim().toUpperCase();
  const list = offerings(id, notices);
  return (
    <div className="stack course-info">
      <div>
        <strong>{name}</strong> <small className="muted">{id}</small>
      </div>
      <section className="stack">
        <h4>강의계획서</h4>
        <p className="muted">
          연세포탈 수강편람에서 학기를 고르고 학정번호로 검색하면 계획 열에서
          강의계획서를 볼 수 있습니다.
        </p>
        <div className="row wrap">
          <SyllabusButton code={id} />
        </div>
      </section>
      <section className="stack">
        <h4>개설 기록</h4>
        <small className="muted">{label}</small>
        {list.length ? (
          <ul className="offerings">
            {list.slice(0, 4).map((o) => (
              <li key={o.term}>
                <span>
                  {o.term} ·{" "}
                  {o.source === "교양 공지" ? "교양 공지(실시간)" : o.source} ·{" "}
                  {o.sections.length}개 분반
                </span>
                <small className="muted">
                  {o.sections
                    .slice(0, 6)
                    .map(
                      (s) =>
                        s.section.split("-")[1] +
                        "반 " +
                        s.time +
                        " " +
                        s.campus + (s.credits === null ? " · 학점 직접 입력" : s.creditYear ? " · 요람 "+s.credits+"학점" : "") + (s.conflict ? " · 출처 불일치" : ""),
                    )
                    .join(" · ")}
                  {o.sections.length > 6 &&
                    " 외 " + (o.sections.length - 6) + "개"}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            보유한 자료에 이 과목의 분반이 없습니다. 수강편람에서 확인하세요.
          </p>
        )}
      </section>
    </div>
  );
}

export function LiveCourseInfo({
  code,
  name,
  taken,
}: {
  code: string;
  name: string;
  taken?: boolean;
}) {
  const feed = useNoticeFeed();
  return (
    <CourseInfo
      code={code}
      name={name}
      taken={taken}
      notices={feed.rows}
      label={feed.label}
    />
  );
}
