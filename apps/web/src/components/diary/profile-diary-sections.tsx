"use client";

import { useState } from "react";
import { BookOpen, CloudOff, ListPlus, Star } from "lucide-react";
import { formatStarsNumber, loadedTail, profileDiarySummary, ratingDistribution, shouldHideReview, type ProfileStats } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { SectionHeader } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DIARY_PAGE_SIZE,
  diaryKeys,
  fetchDiaryPage,
  fetchProfileStats,
  formatShortDay,
  playingNow,
  type DiaryEntry,
  type DiaryPage,
  type PlayingEntry,
} from "@/lib/diary";
import { cn } from "@/lib/utils";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "./lists";
import { LogGameSheet } from "./log-game-sheet";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryRow, LogMarks, ReviewText, gameHref } from "./parts";
import { useAudienceKey, usePlayingStatuses, useProfileAudience } from "./profile-audience";
import { useDiary } from "./scope";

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
        ? Promise.resolve({ entries: [], hasMore: false })
        : fetchDiaryPage(supabase, profileId!, { limit: DIARY_PAGE_SIZE }, audience),
    Boolean(profileId),
    { isEmpty: (page) => page.entries.length === 0, merge: keepOlderEntries },
  );
}

function formatAverage(average: number) {
  return (average / 2).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export const textAction = "hit inline-flex min-h-8 items-center rounded-button px-1 text-subhead font-medium text-accent-text";

export function RatingHistogram({ distribution, average }: { distribution: Record<string, number>; average: number | null }) {
  const buckets = ratingDistribution(distribution);
  const total = buckets.reduce((sum, count) => sum + count, 0);
  const peak = Math.max(1, ...buckets);
  const summary = total
    ? `Distribuição de ${total} ${total === 1 ? "nota" : "notas"}: ${buckets
        .map((count, index) => (count ? `${formatStarsNumber(index + 1)} estrelas, ${count}` : ""))
        .filter(Boolean)
        .join("; ")}.`
    : "Ainda sem notas.";
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="tabular flex items-center gap-1.5 text-title2 font-semibold text-label">
          <Star aria-hidden className="size-5 fill-current text-accent-text" strokeWidth={0} />
          {average ? formatAverage(average) : "–"}
        </p>
        <p className="tabular text-footnote text-label-2">{total ? `${total} ${total === 1 ? "nota" : "notas"}` : "Sem notas ainda"}</p>
      </div>
      <div role="img" aria-label={summary} className="mt-3 flex h-24 items-end gap-1">
        {buckets.map((count, index) => (
          <div key={index} title={`${formatStarsNumber(index + 1)} ★: ${count}`} className="flex h-full min-w-0 flex-1 items-end">
            <div
              className={cn("w-full rounded-t-[4px]", count ? "bg-accent" : "bg-fill-3")}
              style={{ height: count ? `${Math.max(8, (count / peak) * 100)}%` : "3px" }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 flex justify-between text-caption text-label-2">
        <span>½</span>
        <span>★★★★★</span>
      </div>
    </div>
  );
}

export function profileSubPath(profileId: string, page: "seguidores" | "seguindo" | "diario" | "listas") {
  return `/perfil/${encodeURIComponent(profileId)}/${page}`;
}

function PlayingStrip({ entries }: { entries: readonly PlayingEntry[] }) {
  return (
    <section aria-label="Jogando agora">
      <SectionHeader title="Jogando agora" />
      <HorizontalScroller
        className="-mx-4 mt-2 sm:mx-0"
        scrollerClassName="gap-3 px-4 pb-1 sm:px-0"
        fade={24}
      >
        {entries.map((entry) => (
          <Link
            key={entry.game.id}
            href={gameHref(entry.game.id)}
            className="block w-[5.75rem] shrink-0 press:scale-[0.97] sm:w-28"
            title={entry.game.title}
          >
            <Poster src={entry.game.image_url} title={entry.game.title} className="w-full" />
            <span className="mt-1.5 block truncate text-footnote font-medium text-label">{entry.game.title}</span>
            <span className="tabular block text-caption text-label-2">desde {formatShortDay(entry.since.slice(0, 10))}</span>
          </Link>
        ))}
      </HorizontalScroller>
    </section>
  );
}

function RecentReviews({ entries, viewerId, onOpen }: { entries: readonly DiaryEntry[]; viewerId: string | null; onOpen: (entry: DiaryEntry) => void }) {
  const audience = useProfileAudience();
  return (
    <section aria-label="Resenhas recentes">
      <SectionHeader title="Resenhas recentes" />
      <ul className="card mt-2 divide-y divide-separator overflow-hidden">
        {entries.map((entry) => (
          <li key={entry.id} className="px-4 py-3">
            <button type="button" onClick={() => onOpen(entry)} className="flex w-full min-w-0 items-center gap-3 text-left">
              <Poster src={entry.game.image_url} title={entry.game.title} thumb className="w-10" />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="truncate text-headline text-label">{entry.game.title}</span>
                  {entry.game.release_year ? <span className="tabular shrink-0 text-footnote text-label-2">{entry.game.release_year}</span> : null}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-2 text-footnote text-label-2">
                  <LogMarks log={{ ...entry, review: null }} />
                  <span className="tabular">{formatShortDay(entry.played_on)}</span>
                </span>
              </span>
            </button>
            <ReviewText
              text={entry.review!}
              masked={audience ? entry.spoiler : shouldHideReview(entry, viewerId)}
              clamp
              className="mt-2.5"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LoadFailed({ what, onRetry }: { what: string; onRetry: () => unknown }) {
  return (
    <EmptyState
      compact
      icon={<CloudOff />}
      title={`Não foi possível carregar ${what}`}
      action={
        <Button variant="tinted" onClick={() => void onRetry()}>
          Tentar de novo
        </Button>
      }
    />
  );
}

export function ProfileDiary({ profileId, mine, name }: { profileId: string; mine: boolean; name: string }) {
  const { userId } = useDiary();
  const audience = useProfileAudience();
  const stats = useProfileStats(profileId);
  const statuses = usePlayingStatuses(profileId);
  const diary = useDiaryLogs(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const [logging, setLogging] = useState(false);

  const settled = (query: { data: unknown; status: string }) => query.data !== undefined || query.status === "error";
  if (!settled(statuses) || !settled(diary)) return <Skeleton className="h-[21rem] w-full rounded-card" />;
  const numbers = stats.data?.visible ? stats.data : null;
  const entries = diary.data?.entries || [];
  const recent = entries.slice(0, 5);
  const reviews = entries.filter((entry) => entry.review).slice(0, 3);
  const playing = playingNow(statuses.data ?? null, entries).slice(0, 12);
  const summary = numbers && profileDiarySummary(numbers, new Date().getFullYear());

  return (
    <div className="space-y-8">
      {playing.length > 0 && <PlayingStrip entries={playing} />}

      {reviews.length > 0 && <RecentReviews entries={reviews} viewerId={userId} onOpen={detail.show} />}

      {recent.length > 0 && (
        <section aria-label="Diário recente">
          <SectionHeader
            title="Diário recente"
            action={
              !audience && (
                <Link href={mine ? "/diario" : profileSubPath(profileId, "diario")} className={textAction}>
                  Ver tudo
                </Link>
              )
            }
          />
          {summary && <p className="tabular text-footnote text-label-2">{summary}</p>}
          <ul className="card mt-2 divide-y divide-separator overflow-hidden">
            {recent.map((entry) => (
              <DiaryRow key={entry.id} entry={entry} onOpen={() => detail.show(entry)} />
            ))}
          </ul>
        </section>
      )}

      {!diary.data && <LoadFailed what="o diário" onRetry={diary.refresh} />}
      {diary.data && !recent.length && (
        <EmptyState
          compact
          icon={<BookOpen />}
          title={mine ? "Seu diário está vazio" : "Nenhum registro por aqui"}
          action={
            mine && (
              <Button variant="tinted" onClick={() => setLogging(true)}>
                Registrar o primeiro jogo
              </Button>
            )
          }
        />
      )}

      {numbers?.average_rating ? (
        <section aria-label="Distribuição de notas">
          <SectionHeader title="Notas" />
          <div className="mt-2">
            <RatingHistogram distribution={numbers.rating_distribution} average={numbers.average_rating} />
          </div>
        </section>
      ) : null}

      {mine && <LogGameSheet open={logging} onOpenChange={setLogging} game={null} />}
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={mine ? null : name} />
    </div>
  );
}

export function ProfileLists({ profileId, mine }: { profileId: string; mine: boolean }) {
  const lists = useLists(profileId);
  if (!lists.data)
    return lists.status === "error" ? (
      <LoadFailed what="as listas" onRetry={lists.refresh} />
    ) : (
      <ListGrid>
        <ListCardSkeleton />
      </ListGrid>
    );
  return lists.data.length ? (
    <ListGrid>
      {lists.data.map((list) => (
        <ListCard key={list.id} list={list} />
      ))}
    </ListGrid>
  ) : (
    <EmptyState
      compact
      icon={<ListPlus />}
      title="Nenhuma lista ainda"
      action={
        mine && (
          <ButtonLink href="/diario?aba=listas" variant="tinted">
            Criar uma lista
          </ButtonLink>
        )
      }
    />
  );
}
