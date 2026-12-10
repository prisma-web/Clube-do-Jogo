"use client";

import { ChevronRight } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ClubMark } from "@/components/club/club-mark";
import type { ClubCardSummary } from "@/components/club/club-showcase-card";
import { useClub } from "@/components/club-context";
import { Badge } from "@/components/ui/badge";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastClub } from "@/hooks/use-last-club";
import { useNotificationBadgeValues } from "@/hooks/use-notification-badges";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { fetchMeetings, nextMeeting, type ClubMeetingSummary } from "@/lib/meetings";
import { clubHomeHref } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { formatEventDate } from "@/lib/when";
import { queryKeys } from "@clube-do-jogo/data";

export function ClubStrip() {
  const { club: current, clubs, loading } = useClub();
  const { isDemo } = useApp();
  const club = useLastClub(current, clubs);
  const badges = useNotificationBadgeValues();
  const cards = useStaleQuery<ClubCardSummary[]>(
    queryKeys.clubCards(clubs.map(({ id }) => id)),
    async () => {
      if (isDemo) return [];
      const { data, error } = await createClient().rpc("my_club_cards");
      if (error) throw error;
      return (data || []) as unknown as ClubCardSummary[];
    },
    Boolean(club),
    { persist: true, keepPrevious: true },
  );
  const meetings = useStaleQuery<ClubMeetingSummary[]>(
    queryKeys.homeMeetings(club?.id),
    () => (isDemo ? Promise.resolve([]) : fetchMeetings(createClient(club!.id), club!.id)),
    Boolean(club),
    { persist: true, staleTime: 120_000 },
  );
  if (!club) return loading ? <Skeleton className="h-[4.25rem] w-full rounded-card" /> : null;
  const game = cards.data?.find((card) => card.club_id === club.id)?.cycle?.game;
  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  const unread = badges.byClub[club.id] || 0;
  const detail = meeting?.starts_at ? `Encontro ${formatEventDate(meeting.starts_at)}` : game?.title;
  return (
    <div className="card relative flex h-[4.25rem] items-center gap-3 overflow-hidden pl-3 pr-3 transition-colors hover:bg-fill-4">
      <span className="relative z-[1] grid w-10 shrink-0 place-items-center">
        {game ? <Poster src={game.image_url} title={game.title} gameId={game.id} thumb className="w-10" /> : <ClubMark club={club} className="size-10 text-footnote" />}
      </span>
      <Link href={clubHomeHref(club.slug)} className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-[inherit]">
        <span className="block truncate text-headline text-label">{club.name}</span>
        <span className="block h-5 truncate text-subhead text-label-2">{detail}</span>
      </Link>
      <Badge count={unread} label={`${unread} novidades no clube`} />
      <ChevronRight aria-hidden className="size-5 shrink-0 text-label-3" />
    </div>
  );
}
