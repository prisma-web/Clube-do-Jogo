"use client";

import { useEffect } from "react";
import { landingRedirect, rememberMember } from "@/lib/member-hint";

export function MemberRedirect() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let alive = true;
    void import("@/lib/web-session").then(({ watchWebSession }) => {
      if (!alive) return;
      stop = watchWebSession((change) => {
        if (change.status !== "known") return;
        rememberMember(Boolean(change.session));
        const home = landingRedirect(window.location.pathname, Boolean(change.session));
        if (home) window.location.replace(home);
      });
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, []);
  return null;
}
