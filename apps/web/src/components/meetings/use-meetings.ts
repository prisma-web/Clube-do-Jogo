"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useClientSession, useMeeting as useSharedMeeting, useMeetings as useSharedMeetings } from "@clube-do-jogo/client";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { uniqueTopic } from "@clube-do-jogo/data";
import { subscribeChannel } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";

function useMeetingChanges(channel: string, onChange: () => void, only?: string) {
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
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(uniqueTopic(channel))
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "club_meetings", filter: `club_id=eq.${clubId}` },
          (payload) => {
            const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as { id?: string };
            if (!only || !row.id || row.id === only) schedule();
          },
        ),
    );
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [channel, clubId, isDemo, only]);
}

export function useMeetings() {
  const { clubId } = useClub();
  const session = useClientSession();
  const queryClient = useQueryClient();
  useMeetingChanges(`meetings:${clubId}`, () => {
    if (clubId) void queryClient.invalidateQueries({ queryKey: keys.meetings(session, clubId) });
  });
  return useSharedMeetings(clubId);
}

export function useMeeting(meetingId: string) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const query = useSharedMeeting(meetingId);
  const { refresh } = query;
  useMeetingChanges(`meeting:${meetingId}`, () => void refresh(), meetingId);
  return { ...query, supabase };
}
