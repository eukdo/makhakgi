"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createUpdates, message } = require("../updates");
test("only stable, newer releases download automatically and restart needs consent", async () => {
  const u = new EventEmitter();
  let checks = 0,
    installs = 0,
    ready;
  u.checkForUpdates = async () => {
    checks++;
    u.emit("update-available", { version: "0.3.0" });
    u.emit("download-progress", { percent: 40.3 });
    return {
      downloadPromise: Promise.resolve().then(() =>
        u.emit("update-downloaded", { version: "0.3.0" }),
      ),
    };
  };
  u.quitAndInstall = (silent, reopen) => {
    assert.equal(silent, false);
    assert.equal(reopen, true);
    installs++;
  };
  const labels = [];
  const pc = createUpdates(
    u,
    (s) => labels.push(message(s)),
    (v) => {
      ready = v;
    },
  );
  pc.install();
  await Promise.all([pc.check(), pc.check()]);
  await pc.check();
  assert.equal(checks, 1);
  assert.equal(ready, "0.3.0");
  assert.ok(labels.some((text) => text.includes("40%")));
  assert.equal(installs, 0);
  assert.equal(u.autoDownload, true);
  assert.equal(u.allowPrerelease, false);
  assert.equal(u.allowDowngrade, false);
  assert.equal(u.autoInstallOnAppQuit, false);
  pc.install();
  pc.install();
  assert.equal(installs, 1);
});
test("offline checks can retry", async () => {
  const u = new EventEmitter();
  u.checkForUpdates = async () => {
    throw Error("offline");
  };
  const pc = createUpdates(
    u,
    () => {},
    () => {},
  );
  assert.equal((await pc.check()).phase, "error");
  u.checkForUpdates = async () => {
    u.emit("update-not-available");
    return {};
  };
  assert.equal((await pc.check()).phase, "latest");
});
