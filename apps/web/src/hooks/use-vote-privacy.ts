"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useClientSession, useVotePrivacy as useSharedVotePrivacy, writeQuery } from "@clube-do-jogo/client";
import { watchChanges } from "@clube-do-jogo/data";
import { OPEN_VOTE_PRIVACY, privacyForMonth, type VotePrivacy } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { createClient } from "@/lib/supabase/client";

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
  const supabase = useMemo(() => createClient(clubId), [clubId]);

  useEffect(() => {
    if (!active || isDemo || !clubId) return;
    return watchChanges(
      supabase,
      [{ event: "*", table: "club_settings", filter: `club_id=eq.${clubId}` }],
      { onChange: () => void refresh() },
    );
  }, [active, clubId, isDemo, refresh, supabase]);

  return {
    privacy: privacyForMonth(query.data ?? OPEN_VOTE_PRIVACY, voteMonth),
    loading: active && query.data === undefined && !query.error,
    setData,
    refresh,
  };
}
