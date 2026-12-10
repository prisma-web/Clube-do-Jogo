"use client";

import { useMemo } from "react";
import { GotyDataClient, queryKeys } from "@clube-do-jogo/data";
import { GOTY_2026_DEFAULT_EVENT, type GotyEventConfig } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

export function useGotyClient() {
  const { isDemo } = useApp();
  return useMemo(() => new GotyDataClient(isDemo ? null : createClient()), [isDemo]);
}

export function useGotyEdition() {
  const { user, isDemo } = useApp();
  const goty = useGotyClient();
  return useStaleQuery<GotyEventConfig>(
    queryKeys.gotyEdition,
    async () => (isDemo ? { ...GOTY_2026_DEFAULT_EVENT } : goty.readEdition()),
    Boolean(user),
    { persist: true, staleTime: 120_000 },
  );
}
