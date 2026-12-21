"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canUse, type Feature } from "./access";
import type { Workspace } from "./storage";
import type { ProRequest } from "./server/pro";

/**
 * Runs a server feature (app/api/pro). The server checks the sign-in itself,
 * so unlocking the button in the browser does not unlock these.
 */
export type ProCall = <T = unknown>(body: ProRequest) => Promise<T>;
async function callPro(db: SupabaseClient | undefined, body: ProRequest) {
  const token = db
    ? (await db.auth.getSession()).data.session?.access_token
    : undefined;
  const response = await fetch("/api/pro", {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  });
  if (!response.ok) {
    const json = await response.json().catch(() => ({}));
    throw new Error(
      typeof json.error === "string"
        ? json.error.slice(0, 300)
        : "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
    );
  }
  return response;
}
const proJson =
  (db?: SupabaseClient): ProCall =>
  async <T,>(body: ProRequest) =>
    (await (await callPro(db, body)).json()) as T;
const proBlob = (db?: SupabaseClient) => async (body: ProRequest) =>
  (await callPro(db, body)).blob();

/** What the signed-in state allows. Every feature is free. */
export function accessFor(w: Workspace) {
  const db = w.client ?? undefined;
  const account = w.mode === "account" && !!db && !!w.userId;
  return {
    account,
    /** Server features need a signed-in account when accounts exist. */
    can: (_feature: Feature) => canUse(account) || !!globalThis.window?.yonseiDesktop?.bundled,
    pro: proJson(db),
    proFile: proBlob(db),
  };
}

export type Access = ReturnType<typeof accessFor>;

const open: Access = {
  account: false,
  can: () => true,
  pro: proJson(),
  proFile: proBlob(),
};
const Context = createContext<Access>(open);

export function AccessProvider({
  value,
  children,
}: {
  value: Access;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAccess() {
  const value = useContext(Context);
  return {
    ...value,
    /** Opens the sign-in dialog. */
    signIn: () => {
      location.hash = "login";
    },
  };
}
