"use client";

import { BookOpen, Star } from "lucide-react";
import { formatStarsNumber, loadedTail, ratingDistribution, shouldHideReview, type ProfileStats } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { ButtonLink } from "@/components/ui/button";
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
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryRow, LogMarks, ReviewText, gameHref } from "./parts";
import { useAudienceKey, usePlayingStatuses, useProfileAudience } from "./profile-audience";
import { personal, useDiary } from "./scope";

/** A person's diary numbers as the reader may see them (`profile_stats`; in the preview, `profile_preview_stats`). */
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

/** A refreshed first page keeps the older entries loaded with "Mostrar mais antigos". */
function keepOlderEntries(fresh: DiaryPage, current: DiaryPage | undefined): DiaryPage {
  if (!current || !fresh.hasMore) return fresh;
  const tail = loadedTail(fresh.entries, current.entries, (entry) => entry.id);
  return tail.length ? { entries: [...fresh.entries, ...tail], hasMore: current.hasMore } : fresh;
}

/**
 * A person's diary (their own, or what the reader may see of someone else's): the first page plus
 * the older pages loaded on this visit, which stay cached so Back finds the same rows.
 */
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

/** A mean on the stored 1–10 scale as stars with one decimal: 8.6 -> "4,3". */
function formatAverage(average: number) {
  return (average / 2).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

const textAction = "hit inline-flex min-h-8 items-center rounded-button px-1 text-subhead font-medium text-accent-text";

function Stat({ value, label, icon }: { value: React.ReactNode; label: string; icon?: React.ReactNode }) {
  return (
    <div className="min-w-0 px-2 py-3 text-center">
      <dd className="tabular flex h-8 items-center justify-center gap-1 text-title2 font-semibold text-label">
        {icon}
        {value}
      </dd>
      <dt className="mt-0.5 truncate text-footnote text-label-2">{label}</dt>
    </div>
  );
}

/**
 * Distribution of the half-star ratings: ten bars from ½ to 5. One accent hue, the scale labelled at
 * both ends, each bar with its count as a tooltip and the whole chart described for screen readers.
 */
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

function SectionSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("w-full rounded-card", className)} />;
}

/** Where a profile's sub-pages live: `/perfil/<id>/seguidores`, `/diario`, `/listas`… */
export function profileSubPath(profileId: string, page: "seguidores" | "seguindo" | "diario" | "listas") {
  return `/perfil/${encodeURIComponent(profileId)}/${page}`;
}

function Count({ value, one, many, href }: { value: number; one: string; many: string; href?: string }) {
  const text = (
    <>
      <span className="tabular font-semibold text-label">{value}</span> {value === 1 ? one : many}
    </>
  );
  return href ? (
    <Link href={href} className="hit rounded-[4px] hover:underline">
      {text}
    </Link>
  ) : (
    <span>{text}</span>
  );
}

/** "Jogando agora": a row of covers (Letterboxd's "currently watching"), each one the game's page. */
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

/** The latest reviews the reader may see, each opening the full entry. */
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
              // In the visitor preview your own spoilers are masked, as a visitor gets them.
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

/**
 * The diary part of a profile, below the favorites (ProfileHero), in Letterboxd's order: numbers,
 * what the person is playing now, recent reviews, recent diary, lists and the rating histogram.
 * Shows only what the reader may see (the database filters by visibility; in "Ver como os outros
 * veem", by the imagined visitor's). `own` adds the actions of your own profile (open the full diary).
 *
 * The sections have different heights from person to person, so they enter strictly top-down: a
 * section is drawn only when everything above it is known, with one skeleton at the frontier.
 * Nothing already on screen ever moves (the requests still run in parallel).
 */
export const ProfileDiarySections = personal(function ProfileDiarySections({
  profileId,
  own,
  name,
}: {
  profileId: string;
  own?: boolean;
  /** The person's name, for the title of their entries' sheet. */
  name?: string | null;
}) {
  const { userId } = useDiary();
  const audience = useProfileAudience();
  const mine = own ?? profileId === userId;
  const stats = useProfileStats(profileId);
  const statuses = usePlayingStatuses(profileId);
  const diary = useDiaryLogs(profileId);
  const lists = useLists(profileId);
  const detail = useLogDetailUrl(diary.data?.entries);

  if (stats.data && !stats.data.visible) return null;
  const numbers = stats.data?.visible ? stats.data : null;
  const entries = diary.data?.entries || [];
  const recent = entries.slice(0, 5);
  const reviews = entries.filter((entry) => entry.review).slice(0, 3);
  const playing = playingNow(statuses.data ?? null, entries).slice(0, 12);
  const shownLists = (lists.data || []).slice(0, 4);
  const year = new Date().getFullYear();
  // Sub-pages of someone else's profile; none in the preview (it shows one page, as a visitor sees it).
  const pages = !mine && !audience;
  // A failed request counts as settled (its section is simply left out), so the rest still shows.
  const settled = (query: { data: unknown; status: string }) => query.data !== undefined || query.status === "error";
  const pending = [stats, statuses, diary, lists].findIndex((query) => !settled(query));
  const frontier = pending === -1 ? 4 : pending;

  return (
    <div className="space-y-8">
      {frontier === 0 && <SectionSkeleton className="h-[7.25rem]" />}
      {frontier > 0 && numbers && (
        <section aria-label="Números do diário" className="card">
          <dl className="grid grid-cols-3 divide-x divide-separator">
            <Stat value={numbers.games_this_year} label={`Jogos ${year}`} />
            <Stat value={numbers.finished} label="Finalizados" />
            <Stat
              value={numbers.average_rating ? formatAverage(numbers.average_rating) : "–"}
              label="Nota média"
              icon={numbers.average_rating ? <Star aria-hidden className="size-4 fill-current text-accent-text" strokeWidth={0} /> : undefined}
            />
          </dl>
          <p className="hairline-t flex flex-wrap items-center justify-center gap-x-1.5 px-4 py-2.5 text-center text-footnote text-label-2">
            <Count value={numbers.followers} one="seguidor" many="seguidores" href={audience ? undefined : profileSubPath(profileId, "seguidores")} />
            <span aria-hidden>·</span>
            <Count value={numbers.following} one="seguindo" many="seguindo" href={audience ? undefined : profileSubPath(profileId, "seguindo")} />
            <span aria-hidden>·</span>
            <Count value={numbers.logs} one="registro" many="registros" />
            <span aria-hidden>·</span>
            <Count value={numbers.reviews} one="resenha" many="resenhas" />
          </p>
        </section>
      )}

      {(frontier === 1 || frontier === 2) && <SectionSkeleton className="h-[21rem]" />}
      {frontier > 2 && playing.length > 0 && <PlayingStrip entries={playing} />}

      {frontier > 2 && reviews.length > 0 && <RecentReviews entries={reviews} viewerId={userId} onOpen={detail.show} />}

      {frontier > 2 && diary.data && (
        <section aria-label="Diário recente">
          <SectionHeader
            title="Diário recente"
            action={
              (mine || pages) &&
              (mine ? (
                <Link href="/diario" className={textAction}>
                  Ver tudo
                </Link>
              ) : (
                recent.length > 0 && (
                  <Link href={profileSubPath(profileId, "diario")} className={textAction}>
                    Ver tudo
                  </Link>
                )
              ))
            }
          />
          <div className="mt-2">
            {recent.length > 0 ? (
              <ul className="card divide-y divide-separator overflow-hidden">
                {recent.map((entry) => (
                  <DiaryRow key={entry.id} entry={entry} onOpen={() => detail.show(entry)} />
                ))}
              </ul>
            ) : (
              <div className="card">
                <EmptyState
                  compact
                  icon={<BookOpen />}
                  title={mine ? "Seu diário está vazio" : "Nenhum registro por aqui"}
                  action={
                    mine && (
                      <ButtonLink href="/diario" variant="tinted" size="sm">
                        Abrir o diário
                      </ButtonLink>
                    )
                  }
                />
              </div>
            )}
          </div>
        </section>
      )}

      {frontier === 3 && (
        <ListGrid>
          <ListCardSkeleton />
        </ListGrid>
      )}
      {frontier > 3 && lists.data && (mine || shownLists.length > 0) && (
        <section aria-label="Listas">
          <SectionHeader
            title="Listas"
            action={
              mine ? (
                <Link href="/diario?aba=listas" className={textAction}>
                  Ver todas
                </Link>
              ) : (
                pages &&
                (lists.data?.length || 0) > shownLists.length && (
                  <Link href={profileSubPath(profileId, "listas")} className={textAction}>
                    Ver todas
                  </Link>
                )
              )
            }
          />
          <div className="mt-2">
            {shownLists.length > 0 ? (
              <ListGrid>
                {shownLists.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ListGrid>
            ) : (
              <div className="card">
                <EmptyState
                  compact
                  title="Nenhuma lista ainda"
                  action={
                    <ButtonLink href="/diario?aba=listas" variant="tinted" size="sm">
                      Criar uma lista
                    </ButtonLink>
                  }
                />
              </div>
            )}
          </div>
        </section>
      )}

      {frontier > 3 && numbers && (
        <section aria-label="Distribuição de notas">
          <SectionHeader title="Notas" />
          <div className="mt-2">
            <RatingHistogram distribution={numbers.rating_distribution} average={numbers.average_rating} />
          </div>
        </section>
      )}

      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={mine ? null : name} />
    </div>
  );
});
