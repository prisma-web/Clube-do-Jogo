"use client";

import { useLayoutEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useTabParam } from "@/components/ui/use-tab-param";
import { emitUrlChange } from "@/hooks/use-url-state";
import { CLUB_TABS } from "@clube-do-jogo/domain";

export function useClubTab() {
  const navigation = useSearchParams();
  useLayoutEffect(emitUrlChange, [navigation]);
  return useTabParam("aba", CLUB_TABS, "agora");
}
