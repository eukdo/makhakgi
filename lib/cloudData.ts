import { z } from "zod";
import { grades, seasons, type Data } from "./types";
import { instructorStore } from "./instructors";
import { tagStore } from "./course-tags";

const label = z.string().min(1).max(300);
const year = z.number().int().min(1900).max(2200);
const term = z.enum(seasons);
const unique = (rows: { id: string }[]) =>
  new Set(rows.map((item) => item.id)).size === rows.length;

const courses = z
  .array(
    z.object({
      id: label,
      code: z.string().max(120),
      name: label,
      category: label,
      credits: z.number().min(0).max(300),
      level: z.number().int().min(0).max(9999),
      area: z.string().max(120).optional(),
      yearLevel: z.number().optional(),
      offered: z.array(label).optional(),
      prereqs: z.array(label).optional(),
      department: z.string().max(120).optional(),
      meeting: z
        .object({
          section: z.string().regex(/^[A-Z]{2,5}\d{3,4}-\d{2,3}-\d{2,3}$/),
          time: z.string().min(1).max(160),
          campus: z.enum(["신촌", "국제", "온라인"]),
          sourceTerm: z.string().regex(/^20\d{2}-[12]학기$/),
          source: z.enum(["편람", "교양 공지", "가져온 자료", "개설 예정"]),
        })
        .optional(),
      year,
      term,
      grade: z.enum(grades),
      retake: z.boolean().optional(),
      accepted: z.boolean().optional(),
      countsAsMajor: z.boolean().optional(),
    }),
  )
  .max(5000)
  .refine(unique);
const semesters = z
  .array(
    z.object({
      id: label,
      year,
      term,
      limit: z.number().min(0).max(300),
      leave: z.boolean(),
      courses,
    }),
  )
  .max(200)
  .refine(unique);

export const graduationSchema = z.object({
  term: z
    .string()
    .regex(/^\d{4}-(02|08)$/)
    .optional(),
  done: z.record(z.string().max(80), z.boolean()),
  english: z
    .object({
      test: z.string().max(100),
      score: z.string().max(60),
      date: z.string().max(12),
    })
    .optional(),
}) as z.ZodType<import("./graduation").GradState>;

export const snapshot = z
  .object({
    graduation: graduationSchema.optional(),
    profile: z.object({
      school: label,
      department: label,
      year,
      track: label,
      scale: z.union([z.literal(4.3), z.literal(4.5)]),
      transfer: z.number().int().min(0).max(6).optional(),
      nickname: z.string().max(20).optional(),
    }),
    courses,
    plans: z
      .array(z.object({ id: label, name: label, semesters }))
      .min(1)
      .max(200)
      .refine(unique),
    active: label,
    target: z.number().min(0).max(4.5),
    reviewTags: tagStore.optional(),
    instructorTags: instructorStore.optional(),
  })
  .refine((data) => data.plans.some((plan) => plan.id === data.active));

export const maxBytes = 3_000_000;

export function normalize(data: unknown): Data {
  const result = snapshot.parse(data);
  if (new TextEncoder().encode(JSON.stringify(result)).length > maxBytes)
    throw new Error("용량 제한을 초과했습니다.");
  return result;
}

export function backup(data: Data, demo: boolean) {
  return JSON.stringify({
    app: "makhakgi",
    version: 1,
    demo,
    data: normalize(data),
  });
}

// Backups made before the rename say "gradpilot"; both stay readable.
const apps = ["makhakgi", "gradpilot"];

export function restore(json: string, demo: boolean): Data {
  const saved = JSON.parse(json);
  if (!apps.includes(saved.app) || saved.version !== 1 || saved.demo !== demo)
    throw new Error("호환되지 않는 백업입니다.");
  return normalize(saved.data);
}

export type LocalMode = "guest";

export const localKey = (mode: LocalMode) => "makhakgi.v1." + mode;
// The key used before the rename. It is read until the next save moves it.
export const legacyKey = (mode: LocalMode) => "gradpilot.v1." + mode;

export function readLocal(store: Pick<Storage, "getItem">, mode: LocalMode) {
  const json = store.getItem(localKey(mode)) ?? store.getItem(legacyKey(mode));
  return json === null ? null : restore(json, false);
}

export function writeLocal(
  store: Pick<Storage, "setItem" | "removeItem">,
  mode: LocalMode,
  data: Data,
) {
  store.setItem(localKey(mode), backup(data, false));
  store.removeItem(legacyKey(mode));
}
