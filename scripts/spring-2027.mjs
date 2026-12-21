import { readFileSync, writeFileSync } from "node:fs";
import { sectionRow } from "../lib/section-rows.mjs";

// Read only the JSON payload. Keep only scheduled teaching names for EEE and liberal courses.
const html = readFileSync(process.argv[2], "utf8");
const payload = html.match(/<script id="course-data" type="application\/json">([\s\S]*?)<\/script>/);
if (!payload || !html.includes("연세 시간표 | 2027-1")) throw Error("2027-1 시간표 형식 확인 필요");
const courses = JSON.parse(payload[1]);
const term = "2027-1학기";
const seen = new Set();
const teachers = {};
const rows = courses.map(({ id, title, credits, campuses, meetings, status, instructor }) => {
  const section = id.replaceAll(":", "-");
  if (seen.has(section) || !title) throw Error(section);
  seen.add(section);
  if (/^(EEE|YC[A-Z]|UC[A-Z])\d{4}-/.test(section) && /^[가-힣]{2,6}$/.test(instructor))
    teachers[section] = instructor;
  const fixed = meetings.filter(m => m[3] !== "video");
  const online = meetings.length && meetings.every(m => m[3] !== "class" || m[4] === "실시간온라인");
  const campus = online ? "온라인" : ({ SC: "신촌", IC: "국제" })[campuses[0]] ?? "미확인";
  const video = meetings.some(m => m[3] === "video" || m[3] === "reserved");
  const mode = online ? (video ? "C3" : "C1") : video ? "B1" : "";
  const regular = fixed.every(([,start,end]) => start % 60 === 0 && end-start === 50);
  const clock = n => Math.floor(n/60) + ":" + String(n%60).padStart(2,"0");
  const time = fixed.map(([day,start,end]) => "월화수목금토일"[day] +
    (regular ? start/60-8 : clock(start)+"~"+clock(end))).join("/") ||
    (meetings.length ? "동영상(시간 자유)" : "시간 미정");
  const conflict = status.includes("출처 간 불일치");
  const usable = !conflict && regular && !!sectionRow(term, section, credits, campus, time);
  return [section, title, credits, campus, time, mode, usable, conflict];
});
if (!rows.length) throw Error("빈 시간표");
console.log(rows.length, rows.filter(r => r[6]).length);
writeFileSync(new URL("../lib/schools/yonsei/data/spring-2027.json", import.meta.url),
  "[\n"+rows.map(row => JSON.stringify(row)).join(",\n")+"\n]\n");
writeFileSync(new URL("../lib/schools/yonsei/data/spring-instructors.json", import.meta.url),
  JSON.stringify(teachers, null, 2)+"\n");
