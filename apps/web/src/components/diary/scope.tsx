"use client";

import { useMemo } from "react";
import { useAppPick } from "@/components/app-provider";
import { ClubContext, useClub } from "@/components/club-context";
import { createDataPort } from "@/lib/supabase/client";

export function PersonalScope({ children }: { children: React.ReactNode }) {
  const context = useClub();
  const value = useMemo(() => ({ ...context, clubId: null, club: null }), [context]);
  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}

export function personal<P extends object>(Component: React.ComponentType<P>) {
  function Scoped(props: P) {
    return (
      <PersonalScope>
        <Component {...props} />
      </PersonalScope>
    );
  }
  Scoped.displayName = `Personal(${Component.displayName || Component.name || "Component"})`;
  return Scoped;
}

export function useDiary() {
  const { user, isDemo } = useAppPick("user", "isDemo");
  const supabase = useMemo(() => createDataPort().database, []);
  const userId = user?.id ?? null;
  return useMemo(() => ({ supabase, userId, isDemo }), [isDemo, supabase, userId]);
}
