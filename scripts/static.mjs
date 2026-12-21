// Static client, read-only public timetable feed and separate Supabase accounts.
import {
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  mkdtempSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import "./prepare-import.mjs";
const require = createRequire(import.meta.url);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const accounts = process.env.NEXT_PUBLIC_ACCOUNT_IDS === "1";
if (
  accounts &&
  (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  ) ||
    !/^sb_publishable_[\w-]+$/.test(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
    ))
)
  throw Error("Missing public account configuration");
mkdirSync("tmp", { recursive: true });
const dir = mkdtempSync("tmp/export-");
for (const file of [
  "app/icon.svg",
  "app/page.tsx",
  "app/layout.tsx",
  "app/globals.css",
  "app/brand.css",
  "app/pc.css",
  "public/icons",
  "components",
  "lib",
  "public/readers",
  "tsconfig.json",
  "postcss.config.mjs",
])
  cpSync(file, join(dir, file), { recursive: true });
writeFileSync(
  join(dir, "app/layout.tsx"),
  readFileSync("app/layout.tsx", "utf8").replace(
    "../node_modules/pretendard",
    "../../../node_modules/pretendard",
  ),
);
writeFileSync(
  join(dir, "next.config.mjs"),
  "export default {output:'export',trailingSlash:true,devIndicators:false}",
);
execFileSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build", "--webpack"],
  {
    cwd: dir,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: accounts
        ? process.env.NEXT_PUBLIC_SUPABASE_URL
        : "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: accounts
        ? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
        : "",
      NEXT_PUBLIC_ACCOUNT_IDS: accounts ? "1" : "0",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
const out = join(dir, "out");
for (const file of readdirSync(out, { recursive: true })) {
  if (/\.(pdf|map|xlsx|csv|test.ts|pem|env)$/i.test(file))
    throw Error("Unexpected output " + file);
  if (
    file.endsWith(".js") &&
    !file.startsWith("readers") &&
    /DEMO001|김민준|데모 계정|SUPABASE_SECRET_KEY/.test(
      readFileSync(join(out, file), "utf8"),
    )
  )
    throw Error("Unexpected client data");
}
writeFileSync(
  join(out, "vercel.json"),
  JSON.stringify({
    framework: null,
    regions: ["icn1"],
    headers: [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ],
  }),
);
const shared = join(out, "api/_shared");
mkdirSync(shared, { recursive: true });
writeFileSync(
  join(out, "api/yonsei.mjs"),
  readFileSync("api/yonsei.mjs", "utf8").replace("../server/", "./_shared/"),
);
cpSync("lib/section-rows.mjs", join(shared, "section-rows.mjs"));
cpSync(
  require.resolve("exceljs/dist/exceljs.min.js"),
  join(shared, "excel.cjs"),
);
cpSync("node_modules/exceljs/LICENSE", join(out, "excel-license.txt"));
writeFileSync(
  join(shared, "yonsei.mjs"),
  readFileSync("server/yonsei.mjs", "utf8")
    .replace('"exceljs"', '"./excel.cjs"')
    .replace("../lib/section-rows.mjs", "./section-rows.mjs"),
);
writeFileSync("tmp/export-dir.txt", out);
console.log("Static output", out);
