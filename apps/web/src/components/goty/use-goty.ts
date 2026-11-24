"use client";

import { useMemo } from "react";
import { GotyDataClient } from "@clube-do-jogo/data";
import { GOTY_2026_DEFAULT_EVENT, type GotyEventConfig } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

/** GOTY 2026 belongs to the legacy club (supabase/migrations/20261130080000, docs/goty.md). */
export const GOTY_LEGACY_CLUB_ID = "00000000-0000-4000-8000-000000000001";

export function useGotyClient() {
  const { isDemo } = useApp();
  return useMemo(() => new GotyDataClient(isDemo ? null : createClient()), [isDemo]);
}

/** The club's GOTY edition (null: the club has none). Members only, under RLS. */
export function useGotyEdition() {
  const { user, isDemo } = useApp();
  const { clubId } = useClub();
  const goty = useGotyClient();
  return useStaleQuery<GotyEventConfig | null>(
    "goty-edition",
    async () => {
      if (isDemo) return clubId === GOTY_LEGACY_CLUB_ID ? { ...GOTY_2026_DEFAULT_EVENT, club_id: clubId } : null;
      return goty.readClubEdition(clubId!);
    },
    Boolean(user && clubId),
    { persist: true, staleTime: 120_000 },
  );
}

const dateTime = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const longDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });

/** "10 de dez., 20:59" */
export function formatGotyDeadline(value: string) {
  return dateTime.format(new Date(value));
}

/** "10 de dezembro" */
export function formatGotyDay(value: string) {
  return longDate.format(new Date(value));
}
