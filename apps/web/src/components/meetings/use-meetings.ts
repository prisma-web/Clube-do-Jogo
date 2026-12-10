"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { rsvpAnsweredMessage, withSummaryRsvp } from "@clube-do-jogo/domain/meetings";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { readClubMeetings } from "@clube-do-jogo/data";
import { errorText } from "@/lib/club-rpc";
import {
  fetchMeeting,
  setOptionVote,
  setRsvp,
  withDetailRsvp,
  withOptionVote,
  type ClubMeetingDetail,
  type ClubMeetingSummary,
  type MeetingOption,
  type RsvpStatus,
} from "@/lib/meetings";
import { uniqueTopic, queryKeys } from "@clube-do-jogo/data";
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
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [channel, clubId, isDemo, only]);
}

export function useMeetings() {
  const { clubId } = useClub();
  const { isDemo } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const query = useStaleQuery<ClubMeetingSummary[]>(
    queryKeys.meetings,
    () => (isDemo ? Promise.resolve([]) : readClubMeetings(supabase, clubId!)),
    Boolean(clubId),
    { staleTime: 0, persist: true, isEmpty: (items) => items.length === 0 },
  );
  const { refresh, setData } = query;
  useMeetingChanges(`meetings:${clubId}`, () => void refresh());

  const applyRsvp = useCallback(
    async (meetingId: string, status: RsvpStatus | null, previous: RsvpStatus | null) => {
      setData((current) => withSummaryRsvp(current || [], meetingId, status));
      try {
        await setRsvp(supabase, meetingId, status);
        return true;
      } catch (error) {
        setData((current) => withSummaryRsvp(current || [], meetingId, previous));
        toast.show({ message: errorText(error, "Não foi possível registrar sua resposta."), tone: "error" });
        return false;
      }
    },
    [setData, supabase, toast],
  );

  const answer = useCallback(
    async (meeting: ClubMeetingSummary, status: RsvpStatus) => {
      const previous = meeting.my_rsvp;
      if (await applyRsvp(meeting.id, status, previous))
        toast.show({
          message: rsvpAnsweredMessage(status),
          undo: () => void applyRsvp(meeting.id, previous, status),
        });
    },
    [applyRsvp, toast],
  );

  return { ...query, answer };
}

export function useMeeting(meetingId: string) {
  const { clubId } = useClub();
  const { user } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const myId = user?.id || "";
  const query = useStaleQuery<ClubMeetingDetail | null>(
    queryKeys.meeting(meetingId),
    () => fetchMeeting(supabase, meetingId),
    true,
    {
      staleTime: 0,
      isEmpty: (detail) => detail === null,
    },
  );
  const { refresh } = query;
  const queryData = query.setData;
  const setData = useCallback(
    (update: (detail: ClubMeetingDetail) => ClubMeetingDetail) =>
      queryData((current) => (current ? update(current) : (current ?? null))),
    [queryData],
  );
  useMeetingChanges(`meeting:${meetingId}`, () => void refresh(), meetingId);

  const fail = useCallback(
    (error: unknown, fallback: string) => toast.show({ message: errorText(error, fallback), tone: "error" }),
    [toast],
  );

  const saveRsvp = useCallback(
    async (status: RsvpStatus | null, reason: string | null, previous: ClubMeetingDetail["my_rsvp"]) => {
      setData((current) => withDetailRsvp(current, myId, status, reason));
      try {
        await setRsvp(supabase, meetingId, status, reason);
        return true;
      } catch (error) {
        setData((current) => withDetailRsvp(current, myId, previous?.status ?? null, previous?.reason ?? null));
        fail(error, "Não foi possível registrar sua resposta.");
        return false;
      }
    },
    [fail, meetingId, myId, setData, supabase],
  );

  const vote = useCallback(
    async (option: MeetingOption) => {
      const available = !option.mine;
      setData((current) => withOptionVote(current, option.id, myId, available));
      try {
        await setOptionVote(supabase, option.id, available);
      } catch (error) {
        setData((current) => withOptionVote(current, option.id, myId, !available));
        fail(error, "Não foi possível registrar sua disponibilidade.");
      }
    },
    [fail, myId, setData, supabase],
  );

  return { ...query, supabase, myId, saveRsvp, vote, fail, edit: setData };
}
