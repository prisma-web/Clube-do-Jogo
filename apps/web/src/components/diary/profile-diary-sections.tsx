"use client";

import { ChevronRight, CloudOff, Gamepad2, Plus } from "lucide-react";
import { GAME_STATUS_LABELS, profileLabels, profileSections, profileShelves, profileSubPath, shouldHideReview } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { GameCollection } from "@/components/game/game-card";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { SectionHeader } from "@/components/ui/page";
import { GameInfoLink } from "@/components/game/game-info-link";
import { openRegistroSheet } from "@/components/registros/registro-store";
import { CoverCard } from "@/components/ui/cover-card";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useClientSession, useProfileDiary, useProfileStats as useClientProfileStats } from "@clube-do-jogo/client";
import type { DiaryEntry } from "@clube-do-jogo/data";
import { formatRegistroDay } from "@clube-do-jogo/domain";
import { ListCard, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { useDesktop } from "@/hooks/use-desktop";
import { LogMarks, ReviewText } from "./parts";
import { useProfileAudience } from "./profile-audience";
import { personal } from "./scope";

export function useProfileStats(profileId: string | null) {
  return useClientProfileStats(profileId, useProfileAudience());
}

export function useDiaryLogs(profileId: string | null) {
  return useProfileDiary(profileId, useProfileAudience());
}

function ProfileSection({ title, href, children }: { title: string; href?: string | false; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <SectionHeader
        title={
          href ? (
            <Link href={href} className="-my-1.5 flex min-h-11 items-center gap-0.5 rounded-button">
              {title}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-label-3" />
            </Link>
          ) : (
            title
          )
        }
      />
      <div className="mt-2 min-[900px]:mt-4">{children}</div>
    </section>
  );
}

export function ReviewCards({ entries, onOpen }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void }) {
  const { userId } = useClientSession();
  const audience = useProfileAudience();
  const desktop = useDesktop();
  const hidden = (entry: DiaryEntry) => (audience ? entry.spoiler : shouldHideReview(entry, userId));
  if (desktop)
    return (
      <ul className="review-covers" data-count={Math.min(entries.length, 3)}>
        {entries.map((entry) => (
          <li key={entry.id} className="min-w-0">
            <CoverCard game={entry.game} coverClassName="w-[8rem]" className="h-[12rem]">
              <div className="flex min-w-0 items-start gap-1">
                <button type="button" onClick={() => onOpen(entry)} className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-[inherit]">
                  <span className="line-clamp-2 whitespace-normal text-headline leading-tight text-label [overflow-wrap:anywhere]">{entry.game.title}</span>
                </button>
                <GameInfoLink gameId={entry.game.id} title={entry.game.title} size="sm" className="relative z-10 -mr-2 -mt-1.5" />
              </div>
              <LogMarks log={{ ...entry, review: null }} className="mt-1" />
              <ReviewText text={entry.review!} masked={hidden(entry)} plain clamp className={hidden(entry) ? "relative z-10 mt-2.5" : "mt-2"} />
              <span className="tabular mt-auto text-footnote text-label-2">{formatRegistroDay(entry)}</span>
            </CoverCard>
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="card divide-y divide-separator overflow-hidden">
      {entries.map((entry) => (
        <li key={entry.id} className="px-4 py-3">
          <div className="flex min-w-0 items-center gap-1">
            <button type="button" onClick={() => onOpen(entry)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <Poster src={entry.game.image_url} title={entry.game.title} thumb className="w-10" />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="truncate text-headline text-label">{entry.game.title}</span>
                  {entry.game.release_year ? <span className="tabular shrink-0 text-footnote text-label-2">{entry.game.release_year}</span> : null}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-2 text-footnote text-label-2">
                  <LogMarks log={{ ...entry, review: null }} />
                  <span className="tabular">{formatRegistroDay(entry)}</span>
                </span>
              </span>
            </button>
            <GameInfoLink gameId={entry.game.id} title={entry.game.title} className="-mr-3" />
          </div>
          <ReviewText
            text={entry.review!}
            masked={hidden(entry)}
            clamp
            className="mt-2.5"
          />
        </li>
      ))}
    </ul>
  );
}

function DiaryShelf({ entries }: { entries: readonly DiaryEntry[] }) {
  return (
    <div className="cover-shelf">
      <HorizontalScroller scrollerClassName="pb-1 pt-1">
        <GameCollection
          entries={entries.map((entry) => ({
            game: entry.game,
            hideYear: true,
            meta: entry.rating ? <LogMarks log={{ ...entry, review: null }} /> : <span className="tabular">{formatRegistroDay(entry)}</span>,
          }))}
          view="grid"
          showStatus={false}
          className="flex"
        />
      </HorizontalScroller>
    </div>
  );
}

const PAIR_MAX = 2;

function DesktopShelves({ entries, title, href }: { entries: readonly DiaryEntry[]; title: string; href: string | false }) {
  const { playing, recent } = profileShelves(entries);
  if (!playing.length && !recent.length) return null;
  const pair = playing.length > 0 && playing.length <= PAIR_MAX && recent.length > 0;
  return (
    <div className={pair ? "shelf-pair" : "space-y-12"} style={{ "--first": playing.length } as React.CSSProperties}>
      {playing.length > 0 && (
        <ProfileSection title={GAME_STATUS_LABELS.playing}>
          <DiaryShelf entries={playing} />
        </ProfileSection>
      )}
      {recent.length > 0 && (
        <ProfileSection title={title} href={href}>
          <DiaryShelf entries={recent} />
        </ProfileSection>
      )}
    </div>
  );
}

function EmptyProfile({ own }: { own: boolean }) {
  return (
    <EmptyState
      icon={<Gamepad2 />}
      title={profileLabels.nothingHere}
      message={own ? undefined : profileLabels.sharedOnly}
      action={
        own && (
          <Button onClick={() => openRegistroSheet({ kind: "pick" })}>
            <Plus aria-hidden />
            {profileLabels.firstRecord}
          </Button>
        )
      }
    />
  );
}

export const ProfileSections = personal(function ProfileSections({ profileId, profileSlug, name, linked }: { profileId: string; profileSlug?: string | null; name: string; linked: boolean }) {
  const diary = useDiaryLogs(profileId);
  const lists = useLists(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const desktop = useDesktop();
  const { userId } = useClientSession();

  const settled = (query: { data: unknown; error: Error | null }) => query.data !== undefined || query.error !== null;
  if (!settled(diary) || !settled(lists)) return <Skeleton className="h-64 w-full rounded-card" />;
  const { games, reviews, lists: shared } = profileSections(diary.data?.entries || [], Boolean(diary.data?.hasMore), lists.data || []);
  const href = (page: "diario" | "resenhas" | "listas", hasMore: boolean) => linked && hasMore && profileSubPath({ id: profileId, slug: profileSlug }, page);

  return (
    <div className="space-y-8 min-[900px]:space-y-12">
      {desktop && <DesktopShelves entries={diary.data?.entries ?? []} title={games.title} href={href("diario", games.more)} />}
      {!desktop && games.items.length > 0 && (
        <ProfileSection title={games.title} href={href("diario", games.more)}>
          <HorizontalScroller className="-mx-4 sm:mx-0" scrollerClassName="gap-3 px-4 pb-1 sm:px-0">
            <GameCollection
              entries={games.items.map((entry) => ({
                game: entry.game,
                hideYear: true,
                meta: entry.rating ? <LogMarks log={{ ...entry, review: null }} /> : <span className="tabular">{formatRegistroDay(entry)}</span>,
              }))}
              view="grid"
              showStatus={false}
              className="flex sm:gap-3 [&>li]:w-28 [&>li]:shrink-0 sm:[&>li]:w-36"
            />
          </HorizontalScroller>
        </ProfileSection>
      )}
      {reviews.items.length > 0 && (
        <ProfileSection title={reviews.title} href={href("resenhas", reviews.more)}>
          <ReviewCards entries={reviews.items} onOpen={detail.show} />
        </ProfileSection>
      )}
      {shared.items.length > 0 && (
        <ProfileSection title={shared.title} href={href("listas", shared.more)}>
          <ListGrid>
            {shared.items.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </ListGrid>
        </ProfileSection>
      )}
      {desktop && diary.data && lists.data && !games.items.length && !shared.items.length && <EmptyProfile own={linked && profileId === userId} />}
      {(!diary.data || !lists.data) && (
        <EmptyState
          compact
          icon={<CloudOff />}
          title="Não foi possível carregar tudo"
          action={
            <Button variant="tinted" onClick={() => void Promise.all([diary.refetch(), lists.refetch()])}>
              Tentar de novo
            </Button>
          }
        />
      )}
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={name} />
    </div>
  );
});
