"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { RSVP_LABELS } from "@clube-do-jogo/domain/meetings";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { errorText } from "@/lib/club-rpc";
import {
  MEETINGS_KEY,
  fetchMeeting,
  fetchMeetings,
  meetingKey,
  setOptionVote,
  setRsvp,
  withDetailRsvp,
  withOptionVote,
  withSummaryRsvp,
  type ClubMeetingDetail,
  type ClubMeetingSummary,
  type MeetingOption,
  type RsvpStatus,
} from "@/lib/meetings";
import { subscribeChannel } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";

/**
 * Calls `onChange` (debounced) when a meeting of the club changes. Every write RPC (suggestion, "posso",
 * RSVP, decision) touches the meeting row, so this one table is enough; `only` narrows it to one meeting.
 */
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
        .channel(channel)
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

/**
 * The club's meetings (open ones and history, one request). Cached per club and kept in the session, so
 * the hub and the list open at once; always revalidated in the background and on live changes.
 */
export function useMeetings() {
  const { clubId } = useClub();
  const { isDemo } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const query = useStaleQuery<ClubMeetingSummary[]>(
    MEETINGS_KEY,
    () => (isDemo ? Promise.resolve([]) : fetchMeetings(supabase, clubId!)),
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

  /** One-tap answer for someone who has not answered yet; "Desfazer" clears it again. */
  const answer = useCallback(
    async (meeting: ClubMeetingSummary, status: RsvpStatus) => {
      const previous = meeting.my_rsvp;
      if (await applyRsvp(meeting.id, status, previous))
        toast.show({
          message: `Resposta registrada: ${RSVP_LABELS[status]}`,
          undo: () => void applyRsvp(meeting.id, previous, status),
        });
    },
    [applyRsvp, toast],
  );

  return { ...query, answer };
}

/** One meeting with its suggestions, answers and members; live while the screen is open. */
export function useMeeting(meetingId: string) {
  const { clubId } = useClub();
  const { user } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const myId = user?.id || "";
  // `null` is a confirmed "not found" (deleted, or of another club).
  const query = useStaleQuery<ClubMeetingDetail | null>(
    meetingKey(meetingId),
    () => fetchMeeting(supabase, meetingId),
    true,
    {
      staleTime: 0,
      isEmpty: (detail) => detail === null,
    },
  );
  const { refresh } = query;
  const queryData = query.setData;
  /** Edits the cached meeting (nothing to edit before it has loaded). */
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

  /** Saves an answer at once. False when it failed (the previous answer is back on screen). */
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

  /** "Posso" on a suggestion: the tap itself is the undo. */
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
