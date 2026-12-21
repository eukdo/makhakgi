// 막학기 데스크톱: the web app in its own window, plus school windows that
// share one Yonsei login. The student signs in on the school's own page;
// the app never sees or stores the password.
"use strict";

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  Notification,
  session,
  shell,
} = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { SERVICES, isSchoolUrl } = require("./services");
const { capturePage } = require("./capture");
const { createSchool } = require("./school");
const { DEFAULT_SHORTCUT, normalizeShortcut, shortcutLabel, createSettings } = require("./shortcut");

const APP_URL = process.env.MAKHAKGI_URL || "https://makhakgi.vercel.app/";
const APP_ORIGIN = new URL(APP_URL).origin;
const bundled = !process.env.MAKHAKGI_URL && (app.isPackaged || process.env.MAKHAKGI_BUNDLE === "1");
const bundlePath = path.join(app.isPackaged ? process.resourcesPath : __dirname, "bundle");
const SCHOOL_PARTITION = "persist:yonsei";
const ICON = path.join(__dirname, "build", "icon.png");

let mainWin = null;
let tray = null;
let quitting = false;
let lastSchoolWin = null;
const schoolWins = new Set();
let settings = null;
let shortcut = { accelerator: "", registered: false };
let trayDeadlines = [];
const { createUpdates, message: updateLabel } = require("./updates");
let updates;
let asking = false;
async function offerUpdate() {
  if (!updates || asking) return;
  if (updates.status().phase !== "ready") {
    await updates.check();
    return;
  }
  asking = true;
  try {
    const { response } = await dialog.showMessageBox({
      type: "info",
      title: "막학기 업데이트",
      message: updateLabel(updates.status()),
      detail: "작업을 저장하고 동기화가 끝났는지 확인하세요. 지금 설치하면 학교 창도 함께 닫힙니다.",
      buttons: ["지금 설치", "나중에"],
      cancelId: 1, defaultId: 1,
    });
    if (response === 0) updates.install();
  } finally { asking = false; }
}
function startUpdates() {
  if (process.platform !== "win32" || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return;
  const { autoUpdater } = require("electron-updater");
  require("electron").autoUpdater.on("before-quit-for-update", () => { quitting = true; });
  updates = createUpdates(autoUpdater, (state) => {
    if (tray && !quitting) refreshTray();
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("app:update-state", updateLabel(state));
  }, () => { void offerUpdate(); });
  setTimeout(() => void updates.check(), 12000).unref();
  setInterval(() => void updates.check(), 6 * 60 * 60 * 1000).unref();
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showMain());

function showMain() {
  if (!mainWin) return createMain();
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

// The quick-launch shortcut: show the app, or hide it when it is already in front.
function toggleMain() {
  if (mainWin && mainWin.isVisible() && mainWin.isFocused() && !mainWin.isMinimized()) mainWin.hide();
  else showMain();
}

function applyShortcut(acc) {
  if (shortcut.registered) globalShortcut.unregister(shortcut.accelerator);
  shortcut = { accelerator: acc || "", registered: false };
  if (acc) {
    try {
      shortcut.registered = globalShortcut.register(acc, toggleMain);
    } catch {}
  }
  if (tray) refreshTray();
  return { ...shortcut, label: shortcutLabel(shortcut.accelerator) };
}

// Notices and deadlines open where they live: school pages in a school
// window, anything else in the system browser, nothing given: the app.
function openTarget(url) {
  if (!url) return showMain();
  if (isSchoolUrl(url)) openSchool(url);
  else openExternal(url);
}

function openExternal(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") shell.openExternal(url);
  } catch {}
}

function createMain() {
  mainWin = new BrowserWindow({
    show: !process.argv.includes("--hidden"),
    width: 1320,
    height: 880,
    minWidth: 380,
    title: "막학기",
    icon: ICON,
    backgroundColor: "#f6f7f9",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      partition: "persist:makhakgi",
      additionalArguments: [`--makhakgi-release=${app.getVersion()}`, ...(bundled ? ["--makhakgi-bundled"] : [])],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWin.removeMenu();
  const wc = mainWin.webContents;
  // Links out of the app: school sites open in a school window, the rest in
  // the system browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (isSchoolUrl(url)) openSchool(url);
    else openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    if (new URL(url).origin === APP_ORIGIN) return;
    e.preventDefault();
    if (isSchoolUrl(url)) openSchool(url);
    else openExternal(url);
  });
  mainWin.on("close", (e) => {
    if (quitting || !tray) return;
    // Keep running in the tray so the school login (a session cookie) stays.
    e.preventDefault();
    mainWin.hide();
  });
  mainWin.on("closed", () => (mainWin = null));
  wc.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F5") {
      event.preventDefault();
      wc.reload();
    }
  });
  mainWin.loadURL(APP_URL);
}

function schoolMenu(win) {
  const wc = win.webContents;
  return Menu.buildFromTemplate([
    { label: "← 뒤로", click: () => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack() },
    { label: "앞으로 →", click: () => wc.navigationHistory.canGoForward() && wc.navigationHistory.goForward() },
    { label: "새로고침", accelerator: "F5", click: () => wc.reload() },
    {
      label: "막학기로 가져오기",
      click: async () => {
        const data = await capturePage(wc);
        if (!mainWin) createMain();
        mainWin.webContents.send("yonsei:captured", data);
        showMain();
      },
    },
    { label: "PDF로 저장", accelerator: "CmdOrCtrl+S", click: () => savePdf(win) },
    { label: "인쇄", accelerator: "CmdOrCtrl+P", click: () => wc.print() },
    { label: "기본 브라우저로 열기", click: () => openExternal(wc.getURL()) },
  ]);
}

function prepareSchoolWindow(win) {
  schoolWins.add(win);
  lastSchoolWin = win;
  win.on("focus", () => (lastSchoolWin = win));
  win.on("closed", () => {
    schoolWins.delete(win);
    if (lastSchoolWin === win) lastSchoolWin = [...schoolWins].pop() || null;
  });
  win.setMenu(schoolMenu(win));
  const wc = win.webContents;
  // School popups (SSO hand-offs, 증명서 viewer) stay inside the app and keep
  // the same login; anything else goes to the system browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || isSchoolUrl(url))
      return {
        action: "allow",
        overrideBrowserWindowOptions: { width: 1100, height: 820, icon: ICON },
      };
    openExternal(url);
    return { action: "deny" };
  });
  wc.on("did-create-window", (child) => prepareSchoolWindow(child));
  wc.on("will-navigate", (e, url) => {
    if (isSchoolUrl(url) || url.startsWith("about:")) return;
    e.preventDefault();
    openExternal(url);
  });
}

function openSchool(url, title, opts = {}) {
  if (url !== "about:blank" && !isSchoolUrl(url)) return null;
  const win = new BrowserWindow({
    width: 1180,
    height: 860,
    title: title || "연세",
    icon: ICON,
    show: opts.show !== false,
    webPreferences: {
      partition: SCHOOL_PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  prepareSchoolWindow(win);
  win.loadURL(url);
  return win;
}

const school = createSchool({
  openWindow: (url, opts) => openSchool(url, opts.title, opts),
  parentWindow: () => mainWin,
});

async function savePdf(win) {
  const wc = win.webContents;
  const stamp = new Date().toISOString().slice(0, 10);
  const name = (wc.getTitle() || "연세").replace(/[\\/:*?"<>|]+/g, " ").trim();
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "PDF로 저장",
    defaultPath: path.join(app.getPath("documents"), `${name} ${stamp}.pdf`),
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (canceled || !filePath) return null;
  const pdf = await wc.printToPDF({ printBackground: true, pageSize: "A4" });
  await fs.writeFile(filePath, pdf);
  shell.showItemInFolder(filePath);
  return filePath;
}

async function schoolStatus() {
  const ses = session.fromPartition(SCHOOL_PARTITION);
  const cookies = await ses.cookies.get({ domain: "yonsei.ac.kr" });
  return {
    hasLogin: cookies.length > 0,
    cookieCount: cookies.length,
    openWindows: schoolWins.size,
  };
}

// Only the 막학기 page itself may call the desktop bridge.
function fromApp(event) {
  try {
    return new URL(event.senderFrame.url).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error("not allowed");
    return fn(...args);
  });
}

handle("app:update-status", () => updates ? updateLabel(updates.status()) : null);
handle("app:update", () => { void offerUpdate(); });
handle("yonsei:services", () =>
  Object.entries(SERVICES).map(([id, s]) => ({ id, ...s })),
);
handle("yonsei:open", (target, title) => {
  const s = SERVICES[target];
  return !!openSchool(s ? s.url : String(target), s ? s.label : title);
});
handle("school:read", (route) => school.read(String(route)));
handle("school:learnusTasks", () => school.learnusTasks());
handle("school:shuttleSearch", (req) => school.shuttleSearch(req || {}));
handle("school:shuttleHistory", () => school.shuttleHistory());
handle("school:shuttleAct", (req) => school.shuttleAct(req || {}));
handle("school:spaceSearch", (req) => school.spaceSearch(req || {}));
handle("school:spacePrepare", (req) => school.spacePrepare(req || {}));
handle("school:showWorker", () => school.showWorker());
handle("school:links", () =>
  school.resolveLinks(session.fromPartition(SCHOOL_PARTITION)),
);
handle("app:notify", (title, body, url) => {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: String(title).slice(0, 120), body: String(body || "").slice(0, 300), icon: ICON });
  const target = typeof url === "string" && /^https:\/\//.test(url) ? url : "";
  n.on("click", () => openTarget(target));
  n.show();
  return true;
});
handle("app:autoStart", (on) => {
  if (typeof on === "boolean")
    app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] });
  return app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
});
// Get or change the quick-launch shortcut. "" turns it off; an invalid one is refused.
handle("app:shortcut", (acc) => {
  if (typeof acc === "string") {
    const next = acc === "" ? "" : normalizeShortcut(acc);
    if (next === null) return { ...shortcut, label: shortcutLabel(shortcut.accelerator), error: "invalid" };
    const res = applyShortcut(next);
    if (next && !res.registered) {
      // Taken by another app: keep the old one working.
      applyShortcut(settings.get("shortcut", DEFAULT_SHORTCUT));
      return { ...res, error: "taken" };
    }
    settings.set("shortcut", next);
    return res;
  }
  return { ...shortcut, label: shortcutLabel(shortcut.accelerator) };
});
// The nearest deadlines, listed in the tray menu.
handle("app:tray", (items) => {
  trayDeadlines = (Array.isArray(items) ? items : [])
    .slice(0, 8)
    .map((i) => ({
      label: String(i && i.label ? i.label : "").slice(0, 80),
      url: i && typeof i.url === "string" && /^https:\/\//.test(i.url) ? i.url : "",
    }))
    .filter((i) => i.label);
  if (tray) refreshTray();
  return true;
});
handle("yonsei:status", () => schoolStatus());
handle("yonsei:signOut", async () => {
  for (const w of [...schoolWins]) w.close();
  await session.fromPartition(SCHOOL_PARTITION).clearStorageData();
  return schoolStatus();
});
handle("yonsei:capture", async () => {
  if (!lastSchoolWin || lastSchoolWin.isDestroyed()) return null;
  return capturePage(lastSchoolWin.webContents);
});
handle("yonsei:print", async () => {
  if (!lastSchoolWin || lastSchoolWin.isDestroyed()) return false;
  lastSchoolWin.show();
  lastSchoolWin.focus();
  lastSchoolWin.webContents.print();
  return true;
});
handle("yonsei:savePdf", async () => {
  if (!lastSchoolWin || lastSchoolWin.isDestroyed()) return null;
  return savePdf(lastSchoolWin);
});

function goTo(page) {
  showMain();
  if (mainWin) mainWin.webContents.send("app:navigate", page);
}

function trayMenu() {
  const label = shortcutLabel(shortcut.accelerator);
  const deadlines = trayDeadlines.length
    ? trayDeadlines.map((d) => ({ label: d.label, click: () => openTarget(d.url) }))
    : [{ label: "30일 안에 마감 없음", enabled: false }];
  return Menu.buildFromTemplate([
    {
      label: "막학기 열기",
      accelerator: shortcut.registered ? shortcut.accelerator : undefined,
      registerAccelerator: false,
      click: () => showMain(),
    },
    { type: "separator" },
    { label: "다가오는 마감", enabled: false },
    ...deadlines,
    { label: "공지·마감 전체 보기", click: () => goTo("notices") },
    { type: "separator" },
    { label: "연세포털", click: () => openSchool(SERVICES.portal.url, "연세포털") },
    { label: "전자출결", click: () => openSchool(SERVICES.attendance.url, "전자출결") },
    { label: "국제캠 셔틀", click: () => openSchool(SERVICES.shuttle.url, "국제캠 셔틀") },
    { label: "도서관 좌석", click: () => openSchool(SERVICES.librarySeats.url, "도서관 좌석") },
    { label: "LearnUs", click: () => openSchool(SERVICES.learnus.url, "LearnUs") },
    { type: "separator" },
    {
      label: label ? `알림·단축키 설정 (${label})` : "알림·단축키 설정",
      click: () => goTo("alerts"),
    },
    ...(updates ? [{ label: updateLabel(updates.status()) + "  ·  v" + app.getVersion(), click: () => void offerUpdate() }] : []),
    { label: "종료", click: () => { quitting = true; app.quit(); } },
  ]);
}

function refreshTray() {
  tray.setContextMenu(trayMenu());
  const first = trayDeadlines[0];
  const label = shortcutLabel(shortcut.registered ? shortcut.accelerator : "");
  tray.setToolTip(
    ["막학기", first ? first.label.replace(/\s+/g, " ") : "", label ? "빠른 실행 " + label : ""]
      .filter(Boolean)
      .join("\n")
      .slice(0, 127),
  );
}

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  refreshTray();
  tray.on("click", () => showMain());
}

app.on("before-quit", () => {
  quitting = true;
  school.dispose();
});
app.whenReady().then(() => {
  app.setAppUserModelId("kr.makhakgi.desktop");
  if (bundled) require("./client").installClient(session.fromPartition("persist:makhakgi"), APP_ORIGIN, bundlePath);
  settings = createSettings(app.getPath("userData"));
  startUpdates();
  createTray();
  applyShortcut(settings.get("shortcut", DEFAULT_SHORTCUT));
  createMain();
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("activate", () => showMain());
app.on("window-all-closed", () => {
  if (!tray) app.quit();
});
