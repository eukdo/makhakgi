import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  LineCapStyle,
  PDFDocument,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Data, Result } from "../types";
import { activePlan, estimate } from "../academic";
import { earned, gpa } from "../engine";
import { catalog } from "../catalog";
import { history } from "../history";
// Server only: the PDF is built in app/api/pro and sent back as bytes.
// scripts/prepare-import.mjs copies these as plain files at build time.
// Do not read them from node_modules: pnpm links it, and Vercel rejects
// functions that carry symlinked directories.
const fontRoot = process.versions.electron || process.env.MAKHAKGI_DESKTOP_BUILD === "1"
  ? join(require("node:worker_threads").workerData.webRoot, "readers")
  : join(process.cwd(), "public/readers");
const fontFiles = {
  Regular: () => readFile(join(fontRoot, "Regular.ttf")),
  Bold: () => readFile(join(fontRoot, "Bold.ttf")),
};
const fonts = new Map<string, Promise<Uint8Array>>();
function font(weight: keyof typeof fontFiles) {
  let file = fonts.get(weight);
  if (!file) {
    file = fontFiles[weight]();
    fonts.set(weight, file);
  }
  return file;
}

const hex = (h: string) =>
  rgb(
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  );
// Same palette as app/globals.css (light theme).
const C = {
  ink: hex("#181d28"),
  muted: hex("#646e80"),
  faint: hex("#98a1b2"),
  line: hex("#e5e9f0"),
  track: hex("#edf0f6"),
  accent: hex("#305fe6"),
  soft: hex("#edf3ff"),
  success: hex("#108566"),
  successSoft: hex("#e5f4ee"),
  danger: hex("#c53538"),
  dangerSoft: hex("#fbeaea"),
  warning: hex("#a55e04"),
  warningSoft: hex("#fbf1e1"),
  white: rgb(1, 1, 1),
};
const W = 595,
  H = 842,
  M = 40,
  CW = W - M * 2,
  FOOT = 62;

const tone = (status: string): [RGB, RGB] =>
  status === "충족"
    ? [C.success, C.successSoft]
    : status === "계획 반영 시 충족" || status === "이수 중"
      ? [C.accent, C.soft]
      : status === "미충족"
        ? [C.danger, C.dangerSoft]
        : status === "확인 필요"
          ? [C.warning, C.warningSoft]
          : [C.muted, C.track];

const num = (n: number) => String(Math.round(n * 10) / 10);
/** Bulletin quotes carry markdown marks and odd spacing; keep the words only. */
const clean = (s: string) =>
  s
    .replace(/[*#]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/“\s+/g, "“")
    .replace(/\s+”/g, "”")
    .trim();

export async function buildReport(
  data: Data,
  rows: Result[],
  project: boolean,
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle("막학기 졸업요건 분석 리포트");
  const [normal, bold] = await Promise.all(
    (["Regular", "Bold"] as const).map(async (w) =>
      doc.embedFont(await font(w), {
        subset: false,
        // Pretendard swaps "-" and "~" for contextual alternates, and pdf-lib
        // gives those glyphs the wrong width, leaving a gap after them.
        features: { calt: false, clig: false },
      }),
    ),
  );
  const { profile: p } = data,
    plan = activePlan(data);
  const total = rows.find((r) => r.id === "total");
  const date = new Date().toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
  });
  const who = [p.school, p.department, p.year + "학번", p.track].join("  ·  ");
  const basis = project
    ? "계획 반영 · " + plan.name + " 및 이수 중 과목 포함"
    : "현재 이수 기준";

  // ---- drawing helpers, in top-down coordinates -------------------------
  let page!: PDFPage;
  let y = 0;
  const pages: PDFPage[] = [];
  const width = (s: string, size: number, f: PDFFont = normal) =>
    f.widthOfTextAtSize(s, size);
  function text(
    s: string,
    x: number,
    top: number,
    size = 10,
    o: { f?: PDFFont; color?: RGB; align?: "right" | "center" } = {},
  ) {
    const f = o.f ?? normal;
    const w = width(s, size, f);
    const left =
      o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    // `top` is the top of the line box; place the baseline below it.
    page.drawText(s, {
      x: left,
      y: H - top - size * 0.86,
      size,
      font: f,
      color: o.color ?? C.ink,
    });
    return w;
  }
  /** Wraps on spaces (or inside long words), up to `max` lines with an ellipsis. */
  function wrap(s: string, size: number, w: number, max = 99, f = normal) {
    const lines: string[] = [];
    let line = "";
    const push = () => {
      lines.push(line);
      line = "";
    };
    for (const word of s.split(" ")) {
      const next = line ? line + " " + word : word;
      if (width(next, size, f) <= w) {
        line = next;
        continue;
      }
      if (line) push();
      if (width(word, size, f) <= w) {
        line = word;
        continue;
      }
      for (const ch of word) {
        if (width(line + ch, size, f) > w) push();
        line += ch;
      }
    }
    if (line) push();
    if (lines.length > max) {
      let last = lines[max - 1];
      while (last && width(last + "…", size, f) > w) last = last.slice(0, -1);
      lines.length = max;
      lines[max - 1] = last.trimEnd() + "…";
    }
    return lines;
  }
  function box(
    x: number,
    top: number,
    w: number,
    h: number,
    r: number,
    color: RGB,
    border?: RGB,
  ) {
    r = Math.min(r, h / 2, w / 2);
    const path =
      `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} ` +
      `A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} ` +
      `V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    page.drawSvgPath(path, {
      x,
      y: H - top,
      color,
      ...(border ? { borderColor: border, borderWidth: 0.7 } : {}),
    });
  }
  function rule(top: number, x1 = M, x2 = W - M, color = C.line) {
    page.drawLine({
      start: { x: x1, y: H - top },
      end: { x: x2, y: H - top },
      color,
      thickness: 0.6,
    });
  }
  function bar(x: number, top: number, w: number, ratio: number, color: RGB) {
    box(x, top, w, 5, 2.5, C.track);
    const fill = Math.max(0, Math.min(1, ratio)) * w;
    if (fill > 0) box(x, top, Math.max(fill, 5), 5, 2.5, color);
  }
  function pill(label: string, right: number, top: number) {
    const [fg, bg] = tone(label);
    const w = width(label, 8.5, bold) + 14;
    box(right - w, top, w, 16, 8, bg);
    text(label, right - w / 2, top + 3.6, 8.5, {
      f: bold,
      color: fg,
      align: "center",
    });
  }
  /** The app logo (components/ui.tsx), `size` points square, with the wordmark. */
  function logo(x: number, top: number, size: number) {
    const k = size / 36;
    const r = (
      rx: number,
      ry: number,
      w: number,
      h: number,
      rr: number,
      c: RGB,
    ) => box(x + rx * k, top + ry * k, w * k, h * k, rr * k, c);
    r(0, 0, 36, 36, 9, hex("#1f2747"));
    for (let i = 0; i < 7; i++)
      r(4 + i * 3.4, 19 - i * 1.6, 2.4, 9 + i * 1.6, 1.2, hex("#3d6af0"));
    r(28, 6, 4, 22, 2, hex("#ffc83d"));
    const fs = size * 0.62;
    text("막학기", x + size + size * 0.27, top + (size - fs) / 2 + 0.5, fs, {
      f: bold,
    });
  }
  function newPage(first = false) {
    page = doc.addPage([W, H]);
    pages.push(page);
    if (first) {
      y = 40;
      return;
    }
    logo(M, 31, 14);
    text("졸업요건 분석 리포트 · " + basis, M + 58, 35, 8.5, {
      color: C.muted,
    });
    text(p.department + " · " + p.year + "학번", W - M, 35, 8.5, {
      color: C.muted,
      align: "right",
    });
    rule(52);
    y = 70;
  }
  /** Starts a new page when `h` points would run into the footer. */
  function room(h: number) {
    if (y + h > H - FOOT) newPage();
  }
  /** `next` is the height of the first entry, kept on the heading's page. */
  function heading(title: string, count: number, next: number, note?: string) {
    room(42 + next);
    y += 8;
    const w = text(title, M, y, 13, { f: bold });
    text(String(count), M + w + 6, y + 1.5, 10.5, {
      f: bold,
      color: C.accent,
    });
    if (note)
      text(note, W - M, y + 2.5, 8.5, { color: C.faint, align: "right" });
    y += 24;
    rule(y, M, W - M, C.ink);
    y += 2;
  }
  const value = (r: Result) =>
    r.required && r.verified
      ? num(r.current) + " / " + num(r.required) + r.unit
      : "";
  const courseName = (code: string) =>
    data.courses.find((c) => c.code === code)?.name ||
    catalog.find((c) => c.code === code)?.name ||
    history[2026]?.records[code]?.[0] ||
    code;

  // ---- cover: title and overview ----------------------------------------
  newPage(true);
  logo(M, y - 4, 24);
  text(date + " 발행", W - M, y + 3, 9, { color: C.muted, align: "right" });
  y += 40;
  text("졸업요건 분석 리포트", M, y, 24, { f: bold });
  y += 36;
  text(who, M, y, 10.5, { color: C.muted });
  y += 22;
  {
    const w = width(basis, 8.5, bold) + 16;
    box(M, y, w, 18, 9, C.soft);
    text(basis, M + 8, y + 4.6, 8.5, { f: bold, color: C.accent });
  }
  y += 34;

  const counted = rows.filter((r) => r.verified && r.required > 0);
  const met = counted.filter(
    (r) => r.status === "충족" || r.status === "계획 반영 시 충족",
  );
  const left = counted.filter((r) => !met.includes(r));
  const check = rows.filter((r) => !r.verified);
  const done = rows.filter(
    (r) => !check.includes(r) && !left.includes(r) && r.status !== "해당 없음",
  );

  // Overview card: credit ring on the left, key numbers on the right.
  const cardH = 150;
  box(M, y, CW, cardH, 12, C.white, C.line);
  {
    const cx = M + 82,
      cy = y + cardH / 2,
      R = 50;
    const credits = total?.verified ? total.current : earned(data.courses);
    const need = total?.verified ? total.required : 0;
    const ratio = need ? Math.min(1, credits / need) : 0;
    page.drawCircle({
      x: cx,
      y: H - cy,
      size: R,
      borderColor: C.track,
      borderWidth: 11,
    });
    if (ratio > 0) {
      const a = -Math.PI / 2 + ratio * 2 * Math.PI * 0.9999;
      const ex = R * Math.cos(a),
        ey = R * Math.sin(a);
      // SVG y grows downward, so start at the top (0, -R) and sweep clockwise.
      page.drawSvgPath(
        `M 0 ${-R} A ${R} ${R} 0 ${ratio > 0.5 ? 1 : 0} 1 ${ex} ${ey}`,
        {
          x: cx,
          y: H - cy,
          borderColor: ratio >= 1 ? C.success : C.accent,
          borderWidth: 11,
          borderLineCap: LineCapStyle.Round,
        },
      );
    }
    text(need ? Math.round(ratio * 100) + "%" : "–", cx, cy - 13, 19, {
      f: bold,
      align: "center",
    });
    text("총 학점 진행", cx, cy + 10, 8, { color: C.muted, align: "center" });

    const hasGpa = data.courses.some(
      (c) => c.accepted !== false && /^[A-DF]/.test(c.grade),
    );
    const sx = M + 170,
      colW = (CW - 170 - 18) / 2;
    const stats: [string, string, string, RGB?][] = [
      [
        project ? "계획 반영 학점" : "취득 학점",
        num(credits) + (need ? " / " + num(need) : "") + "학점",
        need
          ? credits >= need
            ? "졸업 학점 도달"
            : num(need - credits) + "학점 남음"
          : "졸업 기준 학점 미등록",
      ],
      [
        "전체 평점",
        hasGpa ? gpa(data.courses, p.scale).toFixed(2) + " / " + p.scale : "–",
        hasGpa ? "성적이 나온 과목 기준" : "성적이 입력되지 않았습니다",
      ],
      [
        "요건 충족",
        met.length + " / " + counted.length + "개",
        left.length ? left.length + "개 요건이 남았습니다" : "모두 충족",
        left.length ? C.ink : C.success,
      ],
      [
        "계획상 학점 도달",
        estimate(data),
        check.length ? "확인 필요 " + check.length + "개 별도" : "",
      ],
    ];
    stats.forEach(([label, v, sub, color], i) => {
      const x = sx + (i % 2) * (colW + 18),
        top = y + 24 + Math.floor(i / 2) * 58;
      text(label, x, top, 8.5, { color: C.muted });
      text(v, x, top + 15, 15, { f: bold, color: color ?? C.ink });
      if (sub) text(sub, x, top + 36, 8, { color: C.faint });
    });
    page.drawLine({
      start: { x: sx - 14, y: H - y - 20 },
      end: { x: sx - 14, y: H - y - cardH + 20 },
      color: C.line,
      thickness: 0.6,
    });
  }
  y += cardH + 26;

  // ---- remaining requirements: the part a student acts on ---------------
  if (left.length) {
    heading("남은 요건", left.length, 80);
    for (const r of left) {
      const desc = wrap(clean(r.description), 8.5, CW, 2);
      const names = r.missing.map(courseName);
      const miss = names.length
        ? wrap("남은 과목  " + names.join(", "), 8.5, CW - 16, 2)
        : [];
      const h =
        52 + desc.length * 12.5 + (miss.length ? miss.length * 12.5 + 12 : 0);
      room(h);
      const top = y + 12;
      text(r.title, M, top, 11.5, { f: bold });
      pill(r.status, W - M, top - 1.5);
      text(value(r), M, top + 22, 9.5, { f: bold });
      bar(M + 96, top + 25.5, 300, r.current / r.required, C.accent);
      text(
        num(Math.max(0, r.required - r.current)) + r.unit + " 남음",
        W - M,
        top + 22.5,
        8.5,
        { color: tone(r.status)[0], f: bold, align: "right" },
      );
      let ty = top + 42;
      for (const l of desc) {
        text(l, M, ty, 8.5, { color: C.muted });
        ty += 12.5;
      }
      if (miss.length) {
        ty += 3;
        box(M, ty - 4, CW, miss.length * 12.5 + 7, 6, C.soft);
        for (const l of miss) {
          text(l, M + 8, ty, 8.5, { color: C.accent });
          ty += 12.5;
        }
        ty += 5;
      }
      y = ty + 6;
      rule(y);
    }
    y += 18;
  }

  // ---- met requirements: compact two-column list ------------------------
  if (done.length) {
    heading(project ? "충족·충족 예정 요건" : "충족한 요건", done.length, 44);
    const colW = (CW - 24) / 2;
    for (let i = 0; i < done.length; i += 2) {
      room(44);
      done.slice(i, i + 2).forEach((r, j) => {
        const x = M + j * (colW + 24),
          top = y + 11;
        const [fg] = tone(r.status);
        // check mark
        page.drawSvgPath("M 0 4 L 3.2 7.2 L 9 0.8", {
          x,
          y: H - top - 2,
          borderColor: fg,
          borderWidth: 1.6,
          borderLineCap: LineCapStyle.Round,
        });
        const t = wrap(r.title, 10, colW - 110, 1, bold)[0];
        text(t, x + 15, top, 10, { f: bold });
        text(value(r) || r.status, x + colW, top + 0.5, 9, {
          color: C.muted,
          align: "right",
        });
        bar(
          x + 15,
          top + 18,
          colW - 15,
          r.required ? r.current / r.required : 1,
          fg,
        );
      });
      y += 38;
      rule(y);
    }
    y += 22;
  }

  // ---- needs a manual check: say what to look up, cleanly ---------------
  if (check.length) {
    // Bulletin notes arrive as “quote” (YYYY 대학요람 PDF N쪽) pairs; show
    // each quote as its own line with the page in front.
    const paragraphs = (r: Result) => {
      const quote = /“([^”]*)”\s*\((\d{4}) 대학요람 PDF (\d+)쪽\)/g;
      const items = [...r.description.matchAll(quote)].map(
        (m) => [m[2] + " 요람 " + m[3] + "쪽", clean(m[1])] as const,
      );
      const rest = clean(r.description.replace(quote, ""));
      return [
        ...items.map(([tag, body]) => ({
          tag,
          lines: wrap(body, 8.5, CW - 84, 2),
        })),
        ...(rest ? [{ tag: "", lines: wrap(rest, 8.5, CW - 14, 3) }] : []),
      ];
    };
    const blocks = check.map((r) => {
      const ps = paragraphs(r);
      return {
        r,
        ps,
        h: 34 + ps.reduce((n, x) => n + x.lines.length * 12.5 + 3, 0),
      };
    });
    heading(
      "직접 확인할 항목",
      check.length,
      blocks[0].h,
      "학과 사무실·대학요람에서 확인하세요",
    );
    for (const { r, ps, h } of blocks) {
      room(h);
      const top = y + 12;
      text(r.title, M, top, 11, { f: bold });
      pill(r.status, W - M, top - 2);
      let ty = top + 21;
      const start = ty;
      for (const { tag, lines } of ps) {
        if (tag) text(tag, M + 12, ty, 8, { f: bold, color: C.warning });
        for (const l of lines) {
          text(l, M + (tag ? 84 : 12), ty, 8.5, { color: C.muted });
          ty += 12.5;
        }
        ty += 3;
      }
      page.drawLine({
        start: { x: M + 1, y: H - start + 1 },
        end: { x: M + 1, y: H - (ty - 6) },
        color: C.line,
        thickness: 2,
      });
      y = ty + 3;
      rule(y);
    }
  }

  // ---- footer on every page, now that the page count is known -----------
  const source = rows[0]?.source ?? "";
  pages.forEach((pg, i) => {
    page = pg;
    rule(H - 46);
    text(
      "참고용 분석입니다. 개별 인정 여부와 최종 졸업 심사는 학교에서 확인하세요.",
      M,
      H - 38,
      8,
      { f: bold, color: C.muted },
    );
    text(wrap(source, 7.5, CW - 60, 1)[0] ?? "", M, H - 25, 7.5, {
      color: C.faint,
    });
    text(i + 1 + " / " + pages.length, W - M, H - 37, 8.5, {
      color: C.muted,
      align: "right",
    });
  });
  return doc.save();
}
