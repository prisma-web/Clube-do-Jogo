"use client";

import { useCallback } from "react";
import { useTabParam } from "@/components/ui/use-tab-param";
import { replaceUrlParams } from "@/hooks/use-url-state";
import { QUICK_VOTING_PARAM } from "@/lib/quick-voting";
import { CLUB_TABS, type ClubTab } from "@clube-do-jogo/domain";

const FALLBACK: ClubTab = "agora";

export function useClubTab() {
  const [tab] = useTabParam("aba", CLUB_TABS, FALLBACK);
  const setTab = useCallback(
    (next: ClubTab) => replaceUrlParams({ aba: next === FALLBACK ? null : next, [QUICK_VOTING_PARAM]: null }),
    [],
  );
  return [tab, setTab] as const;
}
