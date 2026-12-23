"use client";

import { CalendarDays, CircleCheck, Clock, MessageCircle } from "lucide-react";
import { useClubCards, useClubsMeetings, useNotificationBadges, usePendingVotes } from "@clube-do-jogo/client";
import {
  clubCycleTimeLeft,
  clubNewsLabel,
  nextMeetingCardLabels,
  nextMeetingPrompt,
  pendingVotesCall,
  pendingVotesMessage,
  quickVotingHref,
  soonestMeeting,
  type ClubMeetingSummary,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useClub, type Club } from "@/components/club-context";
import { ClubMark } from "@/components/club/club-mark";
import { EdgeCover } from "@/components/ui/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { preloadDeckChrome } from "@/lib/quick-deck-preload";
import { clubHomeHref } from "@/lib/sections";
import { calendarTile, formatWeekdayTime } from "@/lib/when";
import { cn } from "@/lib/utils";

const cardClass = "card group relative flex min-h-[8.25rem] overflow-hidden p-0 transition-colors duration-150 hover:bg-bg-3";
const artClass = "w-[5.5rem] shrink-0 self-stretch";
const tagClass = "inline-flex max-w-full items-center gap-1.5 rounded-full bg-fill-3 px-2.5 py-1 text-footnote font-medium text-label [&_svg]:size-4 [&_svg]:shrink-0";

function CardText({ over, title, href, children }: { over?: string; title: string; href: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start justify-center px-4 py-3.5">
      {over && <p className="w-full truncate text-footnote text-label-2">{over}</p>}
      <Link href={href} className="mt-0.5 max-w-full text-headline text-label after:absolute after:inset-0 after:rounded-[inherit]">
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{title}</span>
      </Link>
      <div className="mt-2 flex min-h-7 max-w-full items-center">{children}</div>
    </div>
  );
}

function ClubTile({ club }: { club: Club }) {
  const card = useClubCards().data?.find((item) => item.club_id === club.id);
  const pending = usePendingVotes().data?.find((item) => item.clubId === club.id);
  const unread = useNotificationBadges().byClub[club.id] || 0;
  const game = card?.cycle?.game;
  const left = clubCycleTimeLeft(card?.cycle?.ends_at ?? null);
  return (
    <div className={cardClass}>
      {game ? <EdgeCover game={game} sizes="88px" className={artClass} /> : <ClubMark club={club} className={cn(artClass, "h-auto rounded-none text-title3")} />}
      <CardText over={game ? club.name : undefined} title={game?.title ?? club.name} href={clubHomeHref(club.slug)}>
        {pending ? (
          <Link
            href={quickVotingHref(club.slug)}
            onPointerDown={() => void preloadDeckChrome()}
            aria-label={`${pendingVotesMessage(pending.pending)} em ${club.name}`}
            className={cn(tagClass, "relative z-[1] transition-colors hover:bg-fill-2")}
          >
            <CircleCheck aria-hidden />
            {pendingVotesCall(pending.pending)}
          </Link>
        ) : unread > 0 ? (
          <span className={tagClass}>
            <MessageCircle aria-hidden />
            {clubNewsLabel(unread)}
          </span>
        ) : (
          left && <span className="text-footnote text-label-2">{left.charAt(0).toUpperCase() + left.slice(1)}</span>
        )}
      </CardText>
    </div>
  );
}

function MeetingTile({ meeting, club }: { meeting: ClubMeetingSummary; club: Club }) {
  const date = meeting.starts_at ? calendarTile(meeting.starts_at) : null;
  const place = meeting.location_name?.trim();
  return (
    <div className={cardClass}>
      <span className={cn(artClass, "grid place-content-center bg-fill-4 text-center text-label-2")}>
        {date ? (
          <>
            <strong className="tabular font-display text-[2rem] font-bold leading-none text-label">{date.day}</strong>
            <span className="mt-1 text-caption font-semibold">{date.month}</span>
          </>
        ) : (
          <CalendarDays aria-hidden className="size-8" strokeWidth={1.6} />
        )}
      </span>
      <CardText over={nextMeetingCardLabels.title} title={meeting.label} href={`${clubHomeHref(club.slug)}/encontros/${meeting.id}`}>
        <span className={tagClass}>
          <Clock aria-hidden />
          <span className="truncate">
            {meeting.starts_at ? [formatWeekdayTime(meeting.starts_at), place].filter(Boolean).join(", ") : nextMeetingPrompt(meeting).message}
          </span>
        </span>
      </CardText>
    </div>
  );
}

export function MemberRow() {
  const { clubs, loading } = useClub();
  const found = soonestMeeting(useClubsMeetings(clubs.map(({ id }) => id), { staleTime: 120_000 }));
  const host = found && clubs.find(({ id }) => id === found.clubId);
  if (!clubs.length)
    return loading ? (
      <div aria-hidden className="dh-cards">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-[8.25rem] rounded-card" />
        ))}
      </div>
    ) : null;
  return (
    <section aria-label="Seus clubes" className="dh-cards">
      {clubs.map((club) => (
        <ClubTile key={club.id} club={club} />
      ))}
      {found && host && <MeetingTile meeting={found.meeting} club={host} />}
    </section>
  );
}
