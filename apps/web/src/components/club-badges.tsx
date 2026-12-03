'use client';

import { useState, type CSSProperties } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  clubBadgeDescription,
  clubBadgeKindLabels,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  formatMonth,
  gameCoverUrl,
  type ClubBadge,
  type ClubBadgeKind,
  type ClubBadgesByMember,
} from '@clube-do-jogo/domain';
import { DelayedSkeleton, Skeleton } from '@/components/ui/skeleton';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useApp } from './app-provider';
import { useClub } from './club-provider';

const badgeTone: Readonly<Record<ClubBadgeKind, string>> = {
  finish_streak: 'var(--green)',
  first_finisher: 'var(--yellow)',
  comment_of_month: 'var(--blue)',
};

function toneStyle(kind: ClubBadgeKind): CSSProperties {
  return { '--badge-tone': badgeTone[kind] } as CSSProperties;
}

export function useClubBadges() {
  const { user, isDemo, dataClient, authLoading, clubRevision } = useApp();
  const { clubId } = useClub();
  return useStaleQuery<ClubBadgesByMember>(
    `club-badges:${isDemo}:${user?.id ?? ''}:${clubRevision}`,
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
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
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
          className="club-badge-medal inline-grid size-[18px] shrink-0 cursor-pointer place-items-center rounded-full text-[10px] leading-none"
        >
          {clubBadgeKindLabels[badge.kind].emoji}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={6}
          onClick={event => event.stopPropagation()}
          className="club-badge-popover animated-popup z-[90] max-w-64 rounded-xl border border-separator bg-raised px-3 py-2 text-xs shadow-2xl"
        >
          <strong className="block font-extrabold text-label">{clubBadgeKindLabels[badge.kind].emoji} {clubBadgeTitle(badge)}</strong>
          <span className="mt-0.5 block text-[11px] text-label-2">{clubBadgeDescription(badge)}</span>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function BadgeCard({ badge }: { badge: ClubBadge }) {
  return (
    <li
      title={clubBadgeDescription(badge)}
      data-badge-kind={badge.kind}
      style={toneStyle(badge.kind)}
      className="club-badge-card flex min-w-0 items-center gap-3 rounded-2xl bg-fill-4 p-2 pr-3"
    >
      <span className="relative shrink-0">
        <img src={gameCoverUrl(badge.game.image_url)} alt={`Capa de ${badge.game.title}`} className="club-badge-cover h-14 w-[42px] rounded-lg object-cover" />
        <span aria-hidden className="club-badge-medal absolute -bottom-1.5 -right-2 grid size-6 place-items-center rounded-full text-xs leading-none">{clubBadgeKindLabels[badge.kind].emoji}</span>
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-sm font-extrabold text-label">{clubBadgeTitle(badge)}</strong>
        <span className="block truncate text-xs text-label-2">{badge.game.title}</span>
        <span className="block text-[10px] font-bold text-label-3">{formatMonth(badge.month)}</span>
      </span>
    </li>
  );
}

export function BadgeShelf({ userId, own }: { userId: string; own: boolean }) {
  const query = useClubBadges();
  if (query.isInitialLoading) return own && <DelayedSkeleton loading fallback={<Skeleton className="h-24 w-full rounded-2xl" />} />;
  if (query.error) return null;
  const badges = query.data?.[userId] ?? [];
  if (!badges.length && !own) return null;
  return (
    <section aria-labelledby="club-badges-title" className="club-badges" data-testid="club-badges">
      <h2 id="club-badges-title" className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">Selos · {badges.length}</h2>
      {badges.length
        ? <ul className="grid gap-2.5 sm:grid-cols-2">{badges.map(badge => <BadgeCard key={badge.id} badge={badge} />)}</ul>
        : <p className="card px-4 py-5 text-center text-subhead text-label-2">{clubBadgesEmptyLabel}</p>}
    </section>
  );
}
