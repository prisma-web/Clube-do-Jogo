"use client";

import { useEffect, useMemo } from "react";
import { queryKeys, uniqueTopic } from "@clube-do-jogo/data";
import { OPEN_VOTE_PRIVACY, privacyForMonth } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { subscribeChannel } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";

export function useVotePrivacy(voteMonth: string, enabled = true) {
  const { dataClient, user, isDemo, clubRevision, activeCycle } = useApp();
  const { clubId } = useClub();
  const active = enabled && Boolean(user) && (isDemo || Boolean(clubId));
  const query = useStaleQuery(
    queryKeys.votePrivacy(user?.id),
    () => dataClient.readVotePrivacy(isDemo),
    active,
    { revision: `${clubRevision}:${activeCycle?.id}`, staleTime: 0 },
  );
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { refresh } = query;

  useEffect(() => {
    if (!active || isDemo || !clubId) return;
    return subscribeChannel(supabase, () =>
      supabase.channel(uniqueTopic(`vote-privacy:${clubId}`)).on(
        "postgres_changes",
        { event: "*", schema: "public", table: "club_settings", filter: `club_id=eq.${clubId}` },
        () => void refresh(),
      ),
    );
  }, [active, clubId, isDemo, refresh, supabase]);

  const privacy = privacyForMonth(query.data ?? OPEN_VOTE_PRIVACY, voteMonth);
  return {
    privacy,
    loading: active && query.status === "loading",
    setData: query.setData,
    refresh,
  };
}
