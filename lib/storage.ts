"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyData } from "./initial";
import { myData } from "./me";
import type { Data } from "./types";
import {
  backup,
  legacyKey,
  localKey,
  normalize,
  readLocal,
  restore,
  writeLocal,
  type LocalMode,
} from "./cloudData";
import { accountRemote, Sync, syncLabel, type SyncState } from "./cloudSync";
import { checkPassword, idDomain, loginAddress } from "./accountId";

// The last synced copy of the account, so a returning visit opens the
// dashboard at once while the server copy loads.
const cacheKey = (user: string) => "makhakgi.v1.cache." + user;
function readCache(user: string) {
  try {
    const json = localStorage.getItem(cacheKey(user));
    return json === null ? null : restore(json, false);
  } catch {
    return null;
  }
}
function writeCache(user: string, data: Data) {
  try {
    localStorage.setItem(cacheKey(user), backup(data, false));
  } catch {}
}
function dropCaches() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("makhakgi.v1.cache.")) localStorage.removeItem(key);
  } catch {}
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let client: Promise<SupabaseClient> | undefined;
function connect() {
  return (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(url!, publicKey!, { auth: { flowType: "pkce" } }),
  ));
}

/** The shared client, or null when the app runs without Supabase. */
export function cloudClient() {
  return url && publicKey ? connect() : null;
}

// Supabase keeps the session under sb-<project>-auth-token. Reading the key is
// synchronous, so pages can hide themselves before the client loads.
export function mayHaveSession() {
  if (!url || !publicKey) return false;
  try {
    return Object.keys(localStorage).some((key) =>
      /^sb-.+-auth-token$/.test(key),
    );
  } catch {
    return false;
  }
}

// Confirms the stored session, refreshing an expired access token if needed.
export async function hasSession() {
  if (!mayHaveSession()) return false;
  try {
    const { data } = await (await connect()).auth.getSession();
    return !!data.session;
  } catch {
    return false;
  }
}

type State = {
  mode: LocalMode | "account";
  data: Data;
  email: string;
  scope: string;
  status: string;
  ready: boolean;
  hasGuest: boolean;
  fresh: boolean;
  sync?: SyncState;
  unsaved: boolean;
  userId?: string;
};

const initial: State = {
  data: emptyData,
  mode: "guest",
  scope: "",
  email: "",
  status: "불러오는 중",
  ready: false,
  hasGuest: false,
  fresh: false,
  unsaved: false,
};

function guestExists() {
  try {
    return !!readLocal(localStorage, "guest");
  } catch {
    return false;
  }
}

export function useWorkspace() {
  const [state, set] = useState<State>(initial);
  const [db, setDb] = useState<SupabaseClient>();
  const session = useRef<Sync | null>(null);
  const scope = useRef("");
  const [configError, setConfigError] = useState(false);

  const openLocal = useCallback((fresh?: Data) => {
    session.current?.close();
    session.current = null;
    const newScope = (scope.current = crypto.randomUUID());
    const mode = "guest";
    let data = fresh ?? emptyData;
    let status = "이 기기에 저장";
    let unsaved = false;
    try {
      data = fresh ?? readLocal(localStorage, "guest") ?? emptyData;
      if (fresh) writeLocal(localStorage, mode, data);
    } catch {
      data = fresh ?? emptyData;
      status = "기기 저장소 확인 필요";
      unsaved = !!fresh;
    }
    set({
      ...initial,
      ready: true,
      data,
      mode,
      scope: newScope,
      status,
      hasGuest: guestExists(),
      unsaved,
    });
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let user: string | null | undefined;
    const refresh = () => {
      void session.current?.refresh();
    };
    const retry = () => {
      void session.current?.flush();
      refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", retry);

    if (!url || !publicKey || (window.yonseiDesktop && localStorage.getItem("makhakgi.pc.local") === "1")) openLocal();
    else
      connect()
        .then((supabase) => {
          if (!active) return;
          setDb(supabase);
          const listener = supabase.auth.onAuthStateChange((_event, auth) => {
            if (!active) return;
            const id = auth?.user.id ?? null;
            if (user === id) return;
            user = id;
            if (!id) {
              openLocal();
              return;
            }
            session.current?.close();
            const newScope = (scope.current = crypto.randomUUID());
            const cached = readCache(id);
            let initialRead = true;
            set({
              ...initial,
              scope: newScope,
              mode: "account",
              data: cached ?? emptyData,
              ready: !!cached,
              status: cached ? "동기화 중" : initial.status,
              userId: id,
              email: (auth?.user.email ?? "").replace(idDomain, ""),
              hasGuest: guestExists(),
            });
            const sync = new Sync(
              accountRemote(supabase, id),
              (stage, incoming) => {
                if (!active || session.current !== sync) return;
                const unsaved = ["pending", "failed", "conflict"].includes(
                  stage,
                );
                // The cached copy already on screen keeps its view when the
                // server copy matches it.
                const same =
                  initialRead && incoming !== undefined &&
                  cached !== null &&
                  JSON.stringify(incoming ?? emptyData) ===
                    JSON.stringify(cached);
                if (incoming !== undefined) initialRead = false;
                const reset = incoming !== undefined && !same;
                if (reset) scope.current = crypto.randomUUID();
                if (incoming !== undefined) writeCache(id, incoming ?? emptyData);
                const key = scope.current;
                set((old) => ({
                  ...old,
                  data: reset ? (incoming ?? emptyData) : old.data,
                  fresh: reset ? incoming === null : old.fresh,
                  ready: stage !== "loading" || !!cached,
                  scope: key,
                  sync: stage,
                  status: syncLabel[stage],
                  unsaved,
                }));
              },
            );
            session.current = sync;
            // Run database requests outside the Supabase auth callback.
            setTimeout(() => void sync.refresh(), 0);
          });
          unsubscribe = () => listener.data.subscription.unsubscribe();
        })
        .catch(() => {
          if (!active) return;
          setConfigError(true);
          openLocal();
        });
    return () => {
      active = false;
      unsubscribe?.();
      session.current?.close();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", retry);
    };
  }, [openLocal]);

  useEffect(() => {
    if (!state.unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state.unsaved]);

  const current = () => state.ready && state.scope === scope.current;
  const save = (value: Data, reset = false) => {
    if (!current()) return false;
    let data: Data;
    try {
      data = normalize(myData(value));
    } catch {
      set((old) => ({ ...old, status: "저장 형식 또는 용량 확인 필요" }));
      return false;
    }
    if (state.mode === "account") {
      if (!session.current?.save(data)) return false;
      if (state.userId) writeCache(state.userId, data);
      const key = reset ? (scope.current = crypto.randomUUID()) : scope.current;
      set((old) => ({ ...old, data, scope: key, fresh: false }));
      return true;
    }
    if (reset) {
      openLocal(data);
      return true;
    }
    try {
      writeLocal(localStorage, state.mode, data);
      set((old) => ({
        ...old,
        data,
        status: "이 기기에 저장",
        unsaved: false,
        hasGuest: state.mode === "guest" || old.hasGuest,
      }));
    } catch {
      set((old) => ({
        ...old,
        data,
        status: "저장 실패 · 백업 필요",
        unsaved: true,
      }));
      return false;
    }
    return true;
  };
  function clear() {
    if (!current()) return;
    if (state.mode === "account") {
      save(emptyData, true);
      return;
    }
    localStorage.removeItem(localKey(state.mode));
    localStorage.removeItem(legacyKey(state.mode));
    openLocal();
  }
  async function logout() {
    if (!db || !current() || !state.userId)
      throw new Error("계정을 다시 확인해 주세요.");
    dropCaches();
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error)
      throw new Error("로그아웃하지 못했습니다. 연결을 확인해 주세요.");
  }

  return {
    ...state,
    // One owner: the school record is always theirs (lib/me.ts).
    data: myData(state.data),
    save,
    clear,
    logout,
    cloud: !!db,
    canSwitch: !!url && !!publicKey && !!globalThis.window?.yonseiDesktop,
    switchStorage(local: boolean) {
      if (state.unsaved || state.mode === "account") return;
      if (local) localStorage.setItem("makhakgi.pc.local", "1");
      else localStorage.removeItem("makhakgi.pc.local");
      location.reload();
    },
    client: db,
    async signIn(id: string, password: string) {
      if (!db || !current() || state.mode !== "guest")
        throw new Error("서버 연결을 확인해 주세요.");
      const result = await db.auth.signInWithPassword({
        email: loginAddress(id),
        password,
      });
      if (result.error)
        throw new Error(
          result.error.status === 429
            ? "잠시 후 다시 시도해 주세요."
            : "아이디 또는 비밀번호가 맞지 않습니다.",
        );
    },
    async changePassword(password: string, next: string) {
      checkPassword(next);
      if (!db || !current() || !state.userId || state.unsaved)
        throw new Error("계정과 저장 상태를 확인해 주세요.");
      if (password === next)
        throw new Error("기존과 다른 비밀번호를 입력하세요.");
      const { createClient } = await import("@supabase/supabase-js");
      const check = createClient(url!, publicKey!, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: "gp.reauth." + crypto.randomUUID(),
        },
      });
      const verified = await check.auth.signInWithPassword({
        email: loginAddress(state.email),
        password,
      });
      if (verified.data.user?.id !== state.userId)
        throw new Error("현재 비밀번호가 맞지 않습니다.");
      await check.auth.signOut({ scope: "local" });
      if (!current()) throw new Error("다시 로그인해 주세요.");
      const { data, error } = await db.auth.updateUser({
        password: next,
        current_password: password,
      });
      if (error || data.user?.id !== state.userId)
        throw new Error("현재 비밀번호를 확인하고 다시 시도하세요.");
    },
    configError,
    reload: () => session.current?.refresh(true),
    retry: () => session.current?.flush(),
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
