"use client";
import { useEffect, useState } from "react";
import type { CampusMenu } from "./campus-menu";

type State = { menu?: CampusMenu; error?: string };

/** This week's cafeteria menus from /api/campus-menu; reloads when `today` changes. */
export function useCampusMenu(today: string) {
  const [state, set] = useState<State>({});
  useEffect(() => {
    let live = true;
    fetch("/api/campus-menu")
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(body.days)) throw Error();
        if (live) set({ menu: body });
      })
      .catch(() => {
        if (live) set({ error: "교내 식당 메뉴를 불러오지 못했어요." });
      });
    return () => {
      live = false;
    };
  }, [today]);
  return state;
}
