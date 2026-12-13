"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useClientSession, useMeeting as useSharedMeeting, useMeetings as useSharedMeetings } from "@clube-do-jogo/client";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { watchChanges } from "@clube-do-jogo/data";
import { createClient } from "@/lib/supabase/client";

function useMeetingChanges(onChange: () => void, only?: string) {
  const { clubId } = useClub();
  const { isDemo } = useApp();
  const callback = useRef(onChange);
  useEffect(() => {
    callback.current = onChange;
  });
  useEffect(() => {
    if (!clubId || isDemo) return;
    const supabase = createClient(clubId);
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => callback.current(), 150);
    };
    const unsubscribe = watchChanges(
      supabase,
      [{ event: "*", table: "club_meetings", filter: `club_id=eq.${clubId}` }],
      {
        onChange: (payload) => {
          const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as { id?: string };
          if (!only || !row.id || row.id === only) schedule();
        },
      },
    );
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [clubId, isDemo, only]);
}

export function useMeetings() {
  const { clubId } = useClub();
  const session = useClientSession();
  const queryClient = useQueryClient();
  useMeetingChanges(() => {
    if (clubId) void queryClient.invalidateQueries({ queryKey: keys.meetings(session, clubId) });
  });
  return useSharedMeetings(clubId);
}

export function useMeeting(meetingId: string) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const query = useSharedMeeting(meetingId);
  const { refresh } = query;
  useMeetingChanges(() => void refresh(), meetingId);
  return { ...query, supabase };
}
