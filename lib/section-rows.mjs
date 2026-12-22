// Keep only term, section ID, credits, campus, and meeting periods. Never import instructor data.
// Keep exact clock times for display. The hourly grid reserves touched hours.
export function clockRanges(text) {
  if (!text.includes(":") || text.length > 160) return [];
  const ranges = [];
  for (const part of text.split("/")) {
    const m = part.match(/^([월화수목금토일])(\d{1,2}):([0-5]\d)~(\d{1,2}):([0-5]\d)$/);
    if (!m) return [];
    const day = "월화수목금토일".indexOf(m[1]);
    const start = Number(m[2])*60 + Number(m[3]);
    const end = Number(m[4])*60 + Number(m[5]);
    if (start < 420 || end > 1440 || end <= start) return [];
    const last = ranges.at(-1);
    if (last && last.day === day && last.end === start) last.end = end;
    else ranges.push({day, start, end});
  }
  return ranges;
}

export function periods(text) {
  if (text.includes(":")) {
    const result = new Set();
    for (const { day, start, end } of clockRanges(text))
      for (let h = Math.floor(start/60); h*60 < end; h++)
        result.add(day*32 + h - 7);
    return [...result].sort((a,b) => a-b);
  }
  const s = text.replace(/\s/g, "").replaceAll("，", ",");
  if (!s || s.length > 160 || !/^[월화수목금토일(),0-9/-]+$/.test(s)) return [];
  const days = "월화수목금토일";
  const slots = new Set();
  // A slash separates sessions. Parentheses denote required lab/practice time.
  for (const segment of s
    .replace(/\(([^()]+)\)/g, "/$1/")
    .replace(/\/$/, "")
    .replace(/^\//, "")
    .split(/\/+/)) {
    if (!/^[월화수목금토일]/.test(segment) || segment.endsWith(",")) return [];
    for (const part of segment
      .replace(/,(?=[월화수목금토일])/g, "")
      .split(/(?=[월화수목금토일])/)) {
      const day = days.indexOf(part[0]);
      if (day < 0) return [];
      for (const n of part.slice(1).split(",")) {
        if (!/^(?:-1|[0-9]|1[0-9]|2[0-3])$/.test(n)) return [];
        slots.add(day * 32 + Number(n) + 1);
      }
    }
  }
  return [...slots].sort((a, b) => a - b);
}

export function sectionRow(term, section, credits, campus, time, closed = "") {
  if (
    !/^20\d{2}-[12]학기$/.test(term) ||
    !/^[A-Z]{2,5}\d{4}-\d{2,3}-\d{2,3}$/.test(section) ||
    !["신촌", "국제", "온라인"].includes(campus) ||
    !["", "N", "아니오", "정상", "미폐강", "0"].includes(closed) ||
    !(Number(credits) > 0 && Number(credits) <= 24) ||
    !periods(time).length
  )
    return null;
  return [term, section, Number(credits), campus, time];
}
export function parseSectionTable(rows, fallback = "") {
  const result = [];
  const clean = (x) =>
    String(x ?? "")
      .trim()
      .replace(/\s+/g, "");
  const pad = (s) => s.padStart(2, "0");
  const namedTerm = (s) =>
    clean(s)
      .match(/(20\d\d)(?:학년도)?[-./]?([12])학기/)
      ?.slice(1)
      .join("-") + "학기";
  let columns,
    context = fallback;
  for (const raw of rows) {
    const r = Array.from(raw, clean);
    if (!columns && r.some((x) => x.includes("학부대학개설교과목"))) {
      const term = namedTerm(r.join(" "));
      if (term.startsWith("20")) context = term;
    }
    if (
      r.some((x) => x.includes("학정번호")) &&
      r.includes("학점") &&
      r.includes("강의시간")
    ) {
      const j = r.findIndex((x) => x.includes("학정번호"));
      columns = {
        code: j,
        sub: r.indexOf("분반"),
        lab: r.findIndex((x) => /^실습(분반)?$/.test(x)),
        time: r.indexOf("강의시간"),
        credit: r.indexOf("학점"),
        campus: r.indexOf("캠퍼스"),
        term: r.indexOf("학기"),
        year: r.findIndex((x) => /^학년도|^연도$/.test(x)),
        closed: r.findIndex((x) => /^폐강/.test(x)),
      };
      continue;
    }
    let row;
    if (columns) {
      const c = columns,
        base = r[c.code]?.toUpperCase() ?? "";
      const id = base.includes("-")
        ? base
        : base + "-" + pad(r[c.sub] || "") + "-" + pad(r[c.lab] || "");
      if (!base.includes("-") && !r[c.sub]) continue;
      let term = context;
      if (c.term >= 0) term = namedTerm((r[c.year] ?? "") + (r[c.term] ?? ""));
      row = sectionRow(
        term,
        id,
        r[c.credit],
        r[c.campus],
        r[c.time] || "",
        r[c.closed] ?? "",
      );
    } else if (r.length === 5) {
      row = sectionRow(namedTerm(r[0]), r[1].toUpperCase(), r[2], r[3], r[4]);
    } else if (r.length >= 17 && /^\d+$/.test(r[0])) {
      row = sectionRow(namedTerm(r[1]), r[7], r[12], r[2], r[16], r[14]);
    }
    if (row) result.push(row);
  }
  return result;
}
export async function workbookRows(Workbook, bytes, fallback = "") {
  const book = new Workbook();
  await book.xlsx.load(bytes);
  const out = [];
  for (const s of book.worksheets) {
    if (s.state !== "visible") continue;
    const rows = [];
    s.eachRow((row) => {
      if (rows.length >= 15000) throw Error("시트가 너무 큽니다.");
      const cells = [];
      row.eachCell((cell, i) => {
        if (i <= 50) cells[i - 1] = cell.text;
      });
      rows.push(cells);
    });
    out.push(...parseSectionTable(rows, fallback));
  }
  return out;
}
