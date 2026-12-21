// Bridge exposed to the 막학기 page as window.yonseiDesktop.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");
const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld("yonseiDesktop", {
  version: 5,
  bundled: process.argv.includes("--makhakgi-bundled"),
  release: process.argv.find(v=>v.startsWith("--makhakgi-release="))?.split("=")[1],
  updateStatus: call("app:update-status"),
  update: call("app:update"),
  onUpdate: (cb) => {
    const listener = (_event, label) => cb(label);
    ipcRenderer.on("app:update-state", listener);
    return () => ipcRenderer.removeListener("app:update-state", listener);
  },
  services: call("yonsei:services"),
  open: call("yonsei:open"),
  status: call("yonsei:status"),
  signOut: call("yonsei:signOut"),
  capture: call("yonsei:capture"),
  savePdf: call("yonsei:savePdf"),
  print: call("yonsei:print"),
  read: call("school:read"),
  learnusTasks: call("school:learnusTasks"),
  shuttleSearch: call("school:shuttleSearch"),
  shuttleHistory: call("school:shuttleHistory"),
  shuttleAct: call("school:shuttleAct"),
  spaceSearch: call("school:spaceSearch"),
  spacePrepare: call("school:spacePrepare"),
  showWorker: call("school:showWorker"),
  links: call("school:links"),
  notify: call("app:notify"),
  autoStart: call("app:autoStart"),
  shortcut: call("app:shortcut"),
  setTray: call("app:tray"),
  onCaptured: (cb) => {
    const listener = (_e, data) => cb(data);
    ipcRenderer.on("yonsei:captured", listener);
    return () => ipcRenderer.removeListener("yonsei:captured", listener);
  },
  onNavigate: (cb) => {
    const listener = (_e, page) => cb(page);
    ipcRenderer.on("app:navigate", listener);
    return () => ipcRenderer.removeListener("app:navigate", listener);
  },
});
