"use client";

import { ChevronRight, CloudOff } from "lucide-react";
import { loadedTail, shouldHideReview, type ProfileStats } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { GameCollection } from "@/components/game/game-card";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { SectionHeader } from "@/components/ui/page";
import { GameInfoLink } from "@/components/game/game-info-link";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { demoDiary } from "@/lib/demo-registros";
import { diaryKeys } from "@/lib/diary";
import { DIARY_PAGE_SIZE, fetchDiaryPage, fetchProfileStats, type DiaryEntry, type DiaryPage } from "@clube-do-jogo/data";
import { formatRegistroDay } from "@clube-do-jogo/domain";
import { ListCard, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { LogMarks, ReviewText } from "./parts";
import { useAudienceKey, useProfileAudience } from "./profile-audience";
import { personal, useDiary } from "./scope";

export function useProfileStats(profileId: string | null) {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  const key = useAudienceKey();
  return useStaleQuery<ProfileStats>(
    key(diaryKeys.stats(profileId || "")),
    () => (isDemo ? Promise.resolve({ user_id: profileId!, visible: false }) : fetchProfileStats(supabase, profileId!, audience)),
    Boolean(profileId),
  );
}

function keepOlderEntries(fresh: DiaryPage, current: DiaryPage | undefined): DiaryPage {
  if (!current || !fresh.hasMore) return fresh;
  const tail = loadedTail(fresh.entries, current.entries, (entry) => entry.id);
  return tail.length ? { entries: [...fresh.entries, ...tail], hasMore: current.hasMore } : fresh;
}

export function useDiaryLogs(profileId: string | null) {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  const key = useAudienceKey();
  return useStaleQuery<DiaryPage>(
    key(diaryKeys.logs(profileId || "")),
    () =>
      isDemo
        ? Promise.resolve(demoDiary())
        : fetchDiaryPage(supabase, profileId!, { limit: DIARY_PAGE_SIZE }, audience),
    Boolean(profileId),
    { isEmpty: (page) => page.entries.length === 0, merge: keepOlderEntries },
  );
}

export function profileSubPath(profileId: string, page: "seguidores" | "seguindo" | "diario" | "resenhas" | "listas") {
  return `/perfil/${encodeURIComponent(profileId)}/${page}`;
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
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function ReviewCards({ entries, onOpen }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void }) {
  const { userId } = useDiary();
  const audience = useProfileAudience();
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
            masked={audience ? entry.spoiler : shouldHideReview(entry, userId)}
            clamp
            className="mt-2.5"
          />
        </li>
      ))}
    </ul>
  );
}

const RECENT_GAMES = 10;
const RECENT_REVIEWS = 3;
const RECENT_LISTS = 4;

export function latestPerGame(entries: readonly DiaryEntry[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => !seen.has(entry.game.id) && Boolean(seen.add(entry.game.id)));
}

export const ProfileSections = personal(function ProfileSections({ profileId, name, linked }: { profileId: string; name: string; linked: boolean }) {
  const diary = useDiaryLogs(profileId);
  const lists = useLists(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);

  const settled = (query: { data: unknown; status: string }) => query.data !== undefined || query.status === "error";
  if (!settled(diary) || !settled(lists)) return <Skeleton className="h-64 w-full rounded-card" />;
  const entries = diary.data?.entries || [];
  const more = diary.data?.hasMore;
  const games = latestPerGame(entries);
  const reviews = entries.filter((entry) => entry.review);
  const shared = lists.data || [];
  const href = (page: "diario" | "resenhas" | "listas", hasMore: boolean | undefined) => linked && hasMore && profileSubPath(profileId, page);

  return (
    <div className="space-y-8">
      {games.length > 0 && (
        <ProfileSection title="Últimos jogos" href={href("diario", more || entries.length > Math.min(games.length, RECENT_GAMES))}>
          <HorizontalScroller className="-mx-4 sm:mx-0" scrollerClassName="gap-3 px-4 pb-1 sm:px-0" fade={24}>
            <GameCollection
              entries={games.slice(0, RECENT_GAMES).map((entry) => ({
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
      {reviews.length > 0 && (
        <ProfileSection title="Resenhas" href={href("resenhas", more || reviews.length > RECENT_REVIEWS)}>
          <ReviewCards entries={reviews.slice(0, RECENT_REVIEWS)} onOpen={detail.show} />
        </ProfileSection>
      )}
      {shared.length > 0 && (
        <ProfileSection title={shared.every((list) => list.visibility === "public") ? "Listas públicas" : "Listas"} href={href("listas", shared.length > RECENT_LISTS)}>
          <ListGrid>
            {shared.slice(0, RECENT_LISTS).map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </ListGrid>
        </ProfileSection>
      )}
      {(!diary.data || !lists.data) && (
        <EmptyState
          compact
          icon={<CloudOff />}
          title="Não foi possível carregar tudo"
          action={
            <Button variant="tinted" onClick={() => void Promise.all([diary.refresh(), lists.refresh()])}>
              Tentar de novo
            </Button>
          }
        />
      )}
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={name} />
    </div>
  );
});
