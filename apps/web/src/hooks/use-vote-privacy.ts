"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { keys, portOf, useClientSession, useVotePrivacy as useSharedVotePrivacy, writeQuery } from "@clube-do-jogo/client";
import { OPEN_VOTE_PRIVACY, privacyForMonth, type VotePrivacy } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";

export function useVotePrivacy(voteMonth: string, enabled = true) {
  const { isDemo } = useApp();
  const { clubId } = useClub();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const active = enabled && (isDemo || Boolean(clubId));
  const query = useSharedVotePrivacy(active, { staleTime: 0 });
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: keys.votePrivacy(session) }),
    [queryClient, session],
  );
  const setData = useCallback(
    (next: VotePrivacy | ((current: VotePrivacy | undefined) => VotePrivacy)) =>
      writeQuery<VotePrivacy>(queryClient, keys.votePrivacy(session), next),
    [queryClient, session],
  );
  const realtime = useMemo(() => portOf(session, clubId)?.realtime ?? null, [clubId, session]);

  useEffect(() => {
    if (!active || isDemo || !clubId || !realtime) return;
    return realtime.watch(
      [{ event: "*", table: "club_settings", filter: `club_id=eq.${clubId}` }],
      { onChange: () => void refresh() },
    );
  }, [active, clubId, isDemo, realtime, refresh]);

  return {
    privacy: privacyForMonth(query.data ?? OPEN_VOTE_PRIVACY, voteMonth),
    loading: active && query.data === undefined && !query.error,
    setData,
    refresh,
  };
}
