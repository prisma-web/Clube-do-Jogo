"use client";

import { useCallback } from "react";
import { useTabParam } from "@/components/ui/use-tab-param";
import { replaceUrlParams } from "@/hooks/use-url-state";
import { QUICK_VOTING_PARAM } from "@/lib/quick-voting";
import type { ClubDesktopTab } from "@clube-do-jogo/domain";

const FALLBACK = "agora";

export function useClubTab<T extends ClubDesktopTab>(tabs: readonly (T | typeof FALLBACK)[]) {
  const [tab] = useTabParam<T | typeof FALLBACK>("aba", tabs, FALLBACK);
  const setTab = useCallback(
    (next: T | typeof FALLBACK) => replaceUrlParams({ aba: next === FALLBACK ? null : next, [QUICK_VOTING_PARAM]: null }),
    [],
  );
  return [tab, setTab] as const;
}
