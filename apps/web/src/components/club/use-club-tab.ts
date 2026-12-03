"use client";

import { useTabParam } from "@/components/ui/use-tab-param";
import { CLUB_TABS } from "@clube-do-jogo/domain";

export function useClubTab() {
  return useTabParam("aba", CLUB_TABS, "agora");
}
