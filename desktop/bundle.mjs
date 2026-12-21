import { build } from "esbuild";
import {
  cpSync,
  readFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const desktop = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(desktop, "..");
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import tailwind from "@tailwindcss/postcss";
const require = createRequire(import.meta.url);
const postcss = createRequire(require.resolve("@tailwindcss/postcss"))(
  "postcss",
);
process.chdir(root);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
if (
  (url || key) &&
  (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[\w-]+$/.test(key))
) {
  throw Error("Expected a public Supabase URL and publishable key");
}
await import("../scripts/prepare-import.mjs");
const target = join(desktop, "bundle");
const staging = mkdtempSync(join(desktop, "bundle-tmp-"));
const web = join(staging, "web");
const ui = join(web, "ui");
mkdirSync(ui, { recursive: true });
for (const name of ["readers", "icons"])
  cpSync(join(root, "public", name), join(web, name), { recursive: true });
cpSync(join(desktop, "shell.html"), join(web, "index.html"));
cpSync(
  "node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  join(ui, "font.woff2"),
);
for (const file of ["brand.css", "pc.css"])
  cpSync("app/" + file, join(ui, file));
const input = readFileSync("app/globals.css", "utf8").replace(
  '@import "tailwindcss";',
  '@import "tailwindcss" source(none);\n@source "./page.tsx";\n@source "../components";',
);
const css = await postcss([tailwind()]).process(input, {
  from: join(root, "app/globals.css"),
});
writeFileSync(
  join(ui, "base.css"),
  css.css +
    '\n@font-face{font-family:Pretendard;src:url("/ui/font.woff2");font-weight:45 920;font-display:swap}body{font-family:Pretendard,sans-serif}',
);
await build({
  entryPoints: [join(desktop, "entry.jsx")],
  bundle: true,
  platform: "browser",
  target: "chrome140",
  format: "esm",
  splitting: true,
  outdir: ui,
  minify: true,
  jsx: "automatic",
  legalComments: "eof",
  define: {
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(url),
    "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(key),
    "process.env.NODE_ENV": '"production"',
  },
});
await build({
  entryPoints: [join(desktop, "compute.mjs")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: join(staging, "compute.cjs"),
  minify: true,
  legalComments: "eof",
  define: {
    "process.env.MAKHAKGI_DESKTOP_BUILD": '"1"',
    "process.env.ANTHROPIC_API_KEY": "undefined",
    "process.env.NODE_ENV": '"production"',
  },
});
rmSync(target, { force: true, recursive: true });
renameSync(staging, target);
