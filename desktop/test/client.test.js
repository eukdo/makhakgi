"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { asset, compute } = require("../client");
const path = require("node:path");
const fs = require("node:fs");
const bundle = path.resolve(__dirname, "../bundle");
test("serve only bundled resources under the app origin", () => {
  const from = (name) => asset(new URL(name, "https://makhakgi.vercel.app/"));
  assert.equal(from("/#graduation"), "index.html");
  assert.equal(from("/ui/entry.js?v=3"), "ui/entry.js");
  assert.equal(
    from("/readers/pdf.worker.min.mjs"),
    "readers/pdf.worker.min.mjs",
  );
  assert.equal(from("/compute.cjs"), null);
  assert.equal(from("/api/pro"), null);
});
test(
  "local advisor uses the effective course attempt",
  { skip: !fs.existsSync(path.join(bundle, "compute.cjs")) },
  async () => {
    const c = {
      id: "f",
      code: "EEE4610",
      name: "전기전자종합설계",
      category: "전공필수",
      year: 2025,
      term: "1학기",
      credits: 3,
      level: 4000,
      grade: "F",
    };
    const data = {
      profile: {
        school: "연세대학교 신촌캠퍼스",
        department: "전기전자공학부",
        year: 2022,
        track: "단일전공",
        scale: 4.3,
      },
      courses: [c, { ...c, year: 2026, id: "a", grade: "A0" }],
      plans: [{ id: "main", name: "계획", semesters: [] }],
      active: "main",
      target: 3.8,
    };
    const result = await compute(bundle, {
      action: "advisor",
      question: "재수강",
      data,
    });
    assert.match(result.json.answer, /후보가 없습니다/);
  },
);
