'use client';

import { useState, type CSSProperties } from 'react';
import { Flag, Flame, MessageCircle, type LucideIcon } from 'lucide-react';
import {
  clubBadgeDescription,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  formatMonth,
  type ClubBadge,
  type ClubBadgeKind,
  type ClubBadgesByMember,
} from '@clube-do-jogo/domain';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Poster } from '@/components/ui/poster';
import { DelayedSkeleton, Skeleton } from '@/components/ui/skeleton';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useApp } from './app-provider';
import { useClub } from './club-provider';
import { queryKeys } from '@clube-do-jogo/data';

const badgeTone: Readonly<Record<ClubBadgeKind, string>> = {
  finish_streak: 'var(--green)',
  first_finisher: 'var(--yellow)',
  comment_of_month: 'var(--blue)',
};

const badgeIcon: Readonly<Record<ClubBadgeKind, LucideIcon>> = {
  finish_streak: Flame,
  first_finisher: Flag,
  comment_of_month: MessageCircle,
};

function toneStyle(kind: ClubBadgeKind): CSSProperties {
  return { '--badge-tone': badgeTone[kind] } as CSSProperties;
}

function MedalIcon({ kind }: { kind: ClubBadgeKind }) {
  const Icon = badgeIcon[kind];
  return <Icon aria-hidden fill="currentColor" className="size-[58%]" />;
}

export function useClubBadges() {
  const { user, isDemo, dataClient, authLoading, clubRevision } = useApp();
  const { clubId } = useClub();
  return useStaleQuery<ClubBadgesByMember>(
    queryKeys.clubBadges(isDemo, user?.id, clubRevision),
    () => dataClient.readClubBadges({ isDemo }),
    !authLoading && (isDemo || Boolean(user && clubId)),
    { staleTime: 300_000 },
  );
}

export function BadgeMedal({ badges, userId }: { badges: ClubBadgesByMember | undefined; userId: string }) {
  const [open, setOpen] = useState(false);
  const badge = badges?.[userId]?.[0];
  if (!badge) return null;
  const title = `${clubBadgeTitle(badge)} · ${badge.game.title}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label={`Selo: ${title}`}
          title={title}
          data-badge-kind={badge.kind}
          style={toneStyle(badge.kind)}
          onClick={event => { event.preventDefault(); event.stopPropagation(); setOpen(value => !value); }}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(value => !value);
          }}
          className="club-badge-medal inline-grid size-[18px] shrink-0 cursor-pointer place-items-center rounded-full"
        >
          <MedalIcon kind={badge.kind} />
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        onClick={event => event.stopPropagation()}
        className="club-badge-popover max-w-64 px-3.5 py-2.5"
      >
        <strong className="block text-subhead font-semibold">{clubBadgeTitle(badge)}</strong>
        <span className="mt-0.5 block text-footnote text-label-2">{clubBadgeDescription(badge)}</span>
      </PopoverContent>
    </Popover>
  );
}

function BadgeCard({ badge }: { badge: ClubBadge }) {
  return (
    <li
      title={clubBadgeDescription(badge)}
      data-badge-kind={badge.kind}
      style={toneStyle(badge.kind)}
      className="club-badge-card card flex min-w-0 items-center gap-4 p-3"
    >
      <span className="relative shrink-0">
        <Poster src={badge.game.image_url} title={badge.game.title} gameId={badge.game.id} thumb className="club-badge-cover w-[42px] rounded-lg" />
        <span aria-hidden className="club-badge-medal absolute -bottom-1.5 -right-2.5 grid size-7 place-items-center rounded-full"><MedalIcon kind={badge.kind} /></span>
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-body font-semibold text-label">{clubBadgeTitle(badge)}</strong>
        <span className="block truncate text-subhead text-label-2">{badge.game.title}</span>
        <span className="block text-footnote text-label-3">{formatMonth(badge.month)}</span>
      </span>
    </li>
  );
}

export function BadgeShelf({ userId, own }: { userId: string; own: boolean }) {
  const query = useClubBadges();
  if (query.isInitialLoading) return own && <DelayedSkeleton loading fallback={<Skeleton className="h-24 w-full rounded-card" />} />;
  if (query.error) return null;
  const badges = query.data?.[userId] ?? [];
  if (!badges.length && !own) return null;
  return (
    <section aria-labelledby="club-badges-title" className="club-badges" data-testid="club-badges">
      <h2 id="club-badges-title" className="list-title mb-1.5 px-4">Selos{badges.length > 0 && <span className="tabular ml-1.5 text-label-3">{badges.length}</span>}</h2>
      {badges.length
        ? <ul className="grid gap-2.5 sm:grid-cols-2">{badges.map(badge => <BadgeCard key={badge.id} badge={badge} />)}</ul>
        : <p className="card px-4 py-5 text-center text-subhead text-label-2">{clubBadgesEmptyLabel}</p>}
    </section>
  );
}
