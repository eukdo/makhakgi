"use strict";

/** Only the installed Windows build has an NSIS update channel. */
function createUpdates(updater, onChange, onReady) {
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = false;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  let state = { phase: "idle" };
  let pending;
  function update(phase, detail = {}) {
    state = { phase, ...detail };
    onChange(state);
  }
  updater.on("checking-for-update", () => update("checking"));
  updater.on("update-available", ({ version }) =>
    update("downloading", { version, percent: 0 }),
  );
  updater.on("download-progress", ({ percent }) => {
    const integer = Math.max(0, Math.min(100, Math.floor(percent)));
    if (state.phase === "downloading" && integer !== state.percent)
      update("downloading", { version: state.version, percent: integer });
  });
  updater.on("update-not-available", () => update("latest"));
  updater.on("error", () => update("error"));
  updater.on("update-downloaded", ({ version }) => {
    update("ready", { version });
    onReady(version);
  });
  function check() {
    if (state.phase === "ready") return Promise.resolve(state);
    if (!pending) {
      pending = (async () => {
        update("checking");
        try {
          const info = await updater.checkForUpdates();
          if (!info) update("error");
          else if (info.downloadPromise) await info.downloadPromise;
        } catch {
          update("error");
        }
        return state;
      })().finally(() => {
        pending = undefined;
      });
    }
    return pending;
  }
  return {
    check,
    status: () => state,
    install() {
      if (state.phase !== "ready") return;
      update("installing");
      updater.quitAndInstall(false, true);
    },
  };
}

function message(state) {
  switch (state.phase) {
    case "latest":
      return "최신 버전입니다";
    case "checking":
      return "업데이트 확인 중";
    case "downloading":
      return "v" + state.version + " 다운로드 중 · " + state.percent + "%";
    case "ready":
      return "v" + state.version + " 설치 및 재시작";
    case "installing":
      return "업데이트 설치 중";
    case "error":
      return "업데이트 확인 실패 · 다시 시도";
    default:
      return "업데이트 확인";
  }
}
module.exports = { createUpdates, message };
