"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { Worker } = require("node:worker_threads");

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
};
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
function asset(url) {
  if (url.pathname === "/") return "index.html";
  let name;
  try {
    name = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return null;
  }
  if (
    !/^(?:ui\/|readers\/|icons\/|icon\.svg$)/.test(name) ||
    /[\\:\0]/.test(name) ||
    name.split("/").some((p) => !p || p === "." || p === "..")
  )
    return null;
  return name;
}
function compute(bundle, input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(bundle, "compute.cjs"), {
      workerData: { webRoot: path.join(bundle, "web") },
    });
    const timer = setTimeout(() => finish(new Error("timeout")), 90000);
    function finish(err, result) {
      clearTimeout(timer);
      worker.removeAllListeners("exit");
      void worker.terminate();
      if (err) reject(err);
      else resolve(result);
    }
    worker.once("error", finish);
    worker.once("exit", () => finish(new Error("exit")));
    worker.once("message", (result) => finish(null, result));
    worker.postMessage(input);
  });
}

function installClient(ses, origin, bundle) {
  const remote = (req) =>
    ses.fetch(req, { bypassCustomProtocolHandlers: true });
  ses.protocol.handle("https", async (req) => {
    const url = new URL(req.url);
    if (url.origin !== origin) return remote(req);
    if (url.pathname === "/api/pro" && req.method === "POST") {
      try {
        const body = await req.clone().json();
        // Only the optional online review parser needs the hosted AI service.
        if (
          ["reviewTags", "reviewStatus"].includes(body.action) &&
          req.headers.has("authorization")
        ) {
          try {
            const res = await remote(req);
            if (res.ok) return res;
          } catch {}
        }
        const result = await compute(bundle, body);
        if (result.error)
          return Response.json(result, { status: 422, headers });
        if (result.pdf)
          return new Response(result.pdf, {
            headers: { ...headers, "Content-Type": "application/pdf" },
          });
        return Response.json(result.json, { headers });
      } catch {
        return Response.json(
          {
            error: "PC에서 계산하지 못했어요. 설정을 확인하고 다시 시도하세요.",
          },
          { status: 500, headers },
        );
      }
    }
    if (url.pathname.startsWith("/api/")) return remote(req);
    const name = asset(url);
    if (!name || req.method !== "GET")
      return new Response("Not found", { status: 404 });
    try {
      const bytes = await fs.readFile(path.join(bundle, "web", name));
      return new Response(bytes, {
        headers: {
          ...headers,
          "Content-Type":
            types[path.extname(name)] || "application/octet-stream",
        },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}
module.exports = { installClient, asset, compute };
