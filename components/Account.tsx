"use client";

import { useRef, useState } from "react";
import { Download, Upload, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { backup, maxBytes, restore } from "@/lib/cloudData";
import type { Workspace } from "@/lib/storage";
import { myData, meLabel } from "@/lib/me";
import { ChangePassword } from "./Credentials";

function download(w: Workspace) {
  const file = new Blob([backup(w.data, false)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download =
    "makhakgi-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function Account({
  workspace: w,
  close,
}: {
  workspace: Workspace;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const account = w.mode === "account";

  const blocked = w.sync === "unavailable";
  const cannotSave = blocked || w.sync === "conflict";
  const caption = account ? "계정" : "이 기기";

  async function run(task: () => unknown) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "요청에 실패했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function read(file: File) {
    let value;
    try {
      if (file.size > maxBytes + 1024) throw new Error();
      value = restore(await file.text(), false);
    } catch {
      throw new Error("올바른 " + "개인" + " 백업 파일인지 확인해 주세요.");
    }
    if (
      !confirm(
        (myData(value) !== value ? "백업의 학적이 달라요. " + meLabel + " 기준으로 바뀌고 편입 정보는 제외됩니다.\n" : "") +
        "현재 " +
          caption +
          " 데이터를 백업의 과목 " +
          value.courses.length +
          "개와 계획 " +
          value.plans.length +
          "개로 교체할까요?",
      )
    )
      return;
    if (!w.save(value, true))
      throw new Error("복원할 수 없습니다. 저장 상태를 확인해 주세요.");
    close();
  }

  return (
    <div className="stack" style={{ fontSize: 14, overflowWrap: "anywhere" }}>
      <div className="gp-identity">
        <h3>{account ? w.email : "이 기기에 저장"}</h3>
        <p className="muted" role="status">
          {w.status} · 이수 내역 {w.data.courses.length}개 · 계획{" "}
          {w.data.plans.length}개
        </p>
      </div>

      {account ? (
        <div className="stack">
          {w.sync === "synced" && (
            <p className="muted">
              변경은 자동 저장되고 다른 기기와 동기화됩니다.
            </p>
          )}
          {w.sync === "failed" && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => run(w.retry)}
            >
              <RefreshCw size={16} />
              동기화 재시도
            </button>
          )}
          {cannotSave && (
            <>
              <p style={{ color: "var(--danger)" }}>
                {blocked
                  ? "계정 데이터를 불러오기 전에는 변경 내용을 저장할 수 없습니다."
                  : "다른 기기에서 수정했습니다. 현재 변경을 백업한 후 서버 데이터를 다시 불러오세요."}
              </p>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  if (
                    blocked ||
                    confirm("저장되지 않은 변경을 버리고 다시 불러올까요?")
                  )
                    void run(w.reload);
                }}
              >
                서버에서 다시 불러오기
              </button>
            </>
          )}
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              run(async () => {
                if (
                  w.unsaved &&
                  !confirm(
                    "동기화되지 않은 변경 사항이 사라질 수 있습니다. 로그아웃할까요?",
                  )
                )
                  return;
                await w.logout();
                close();
              })
            }
          >
            <LogOut size={16} />
            로그아웃
          </button>
        </div>
      ) : (
        <p className="muted">
          {w.configError
            ? "로그인 서버 설정을 확인해 주세요."
            : "이 브라우저에만 저장됩니다. 기기를 바꾸기 전에 백업하세요."}
        </p>
      )}

      {!account && w.canSwitch && (
        <button className="btn" disabled={w.unsaved} onClick={() => w.switchStorage(false)}>
          계정 로그인으로 돌아가기
        </button>
      )}
      {!blocked && (
        <div
          className="stack"
          style={{ borderTop: "1px solid var(--line)", paddingTop: 18 }}
        >
          <h3>데이터 관리</h3>
          <p className="muted">
            백업 파일에 성적, 계획과 졸업 체크리스트가 담기니 안전하게 보관하세요.
          </p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button
              className="btn"
              disabled={busy}
              onClick={() => run(() => download(w))}
            >
              <Download size={16} />
              백업 다운로드
            </button>
            <button
              className="btn"
              disabled={busy || cannotSave}
              onClick={() => file.current?.click()}
            >
              <Upload size={16} />
              백업 복원
            </button>
            <input
              hidden
              ref={file}
              type="file"
              accept=".json"
              aria-label="백업 JSON"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                e.target.value = "";
                if (selected) void run(() => read(selected));
              }}
            />
          </div>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button
              className="btn danger"
              disabled={busy || cannotSave}
              onClick={() =>
                run(() => {
                  if (
                    confirm(
                      "현재 " +
                        caption +
                        "의 모든 과목과 계획, 설정을 초기화할까요? 되돌릴 수 없습니다.",
                    )
                  ) {
                    w.clear();
                    close();
                  }
                })
              }
            >
              <Trash2 size={16} />
              데이터 삭제
            </button>
          </div>
        </div>
      )}
      {account && <ChangePassword w={w} />}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
