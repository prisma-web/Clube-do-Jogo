"use client";

import { useState } from "react";
import { BookOpen, Plus, Star } from "lucide-react";
import { FAVORITE_SLOTS, formatStarsNumber, loadedTail, ratingDistribution, type ProfileStats } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DIARY_PAGE_SIZE,
  diaryKeys,
  fetchDiaryPage,
  fetchProfileStats,
  type DiaryPage,
} from "@/lib/diary";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { ListCard, ListCardSkeleton, ListGrid, useLists } from "./lists";
import { LogDetailSheet, useLogDetailUrl } from "./log-detail-sheet";
import { DiaryRow, gameHref } from "./parts";
import { personal, useDiary } from "./scope";

/** A person's diary numbers as the reader may see them (`profile_stats`). */
export function useProfileStats(profileId: string | null) {
  const { supabase, isDemo } = useDiary();
  return useStaleQuery<ProfileStats>(
    diaryKeys.stats(profileId || ""),
    () => (isDemo ? Promise.resolve({ user_id: profileId!, visible: false }) : fetchProfileStats(supabase, profileId!)),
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
  return useStaleQuery<DiaryPage>(
    diaryKeys.logs(profileId || ""),
    () => (isDemo ? Promise.resolve({ entries: [], hasMore: false }) : fetchDiaryPage(supabase, profileId!, { limit: DIARY_PAGE_SIZE })),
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

/**
 * The diary part of a profile, in Letterboxd's order: four favorites, numbers, recent diary, lists
 * and the rating histogram. Shows only what the reader may see (the database filters by visibility).
 * `own` adds the actions of your own profile (edit favorites, open the full diary).
 *
 * The sections have different heights from person to person, so they enter strictly top-down: a
 * section is drawn only when everything above it is known, with one skeleton at the frontier.
 * Nothing already on screen ever moves (the four requests still run in parallel).
 */
export const ProfileDiarySections = personal(function ProfileDiarySections({ profileId, own }: { profileId: string; own?: boolean }) {
  const { userId } = useDiary();
  const mine = own ?? profileId === userId;
  const stats = useProfileStats(profileId);
  const favorites = useFavorites(profileId);
  const diary = useDiaryLogs(profileId);
  const lists = useLists(profileId);
  const [editingFavorites, setEditingFavorites] = useState(false);
  const detail = useLogDetailUrl(diary.data?.entries);

  if (stats.data && !stats.data.visible) return null;
  const numbers = stats.data?.visible ? stats.data : null;
  const highlights = (favorites.data || []).filter((entry) => entry.position).slice(0, FAVORITE_SLOTS);
  const recent = (diary.data?.entries || []).slice(0, 5);
  const shownLists = (lists.data || []).slice(0, 4);
  const year = new Date().getFullYear();
  // A failed request counts as settled (its section is simply left out), so the rest still shows.
  const settled = (query: { data: unknown; status: string }) => query.data !== undefined || query.status === "error";
  const pending = [favorites, stats, diary, lists].findIndex((query) => !settled(query));
  const frontier = pending === -1 ? 4 : pending;

  return (
    <div className="space-y-8">
      {frontier === 0 ? (
        <section aria-busy="true" aria-label="Carregando favoritos">
          <Skeleton className="h-8 w-28" />
          <div className="mt-2 grid grid-cols-4 gap-2 sm:gap-3">
            {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => (
              <Skeleton key={index} className="aspect-[3/4] w-full rounded-[calc(var(--r-card)-4px)]" />
            ))}
          </div>
        </section>
      ) : (
        (mine || highlights.length > 0) && (
          <section aria-label="Jogos favoritos">
            <SectionHeader
              title="Favoritos"
              action={
                mine && (
                  <button type="button" className={textAction} onClick={() => setEditingFavorites(true)}>
                    Editar
                  </button>
                )
              }
            />
            <ul className="mt-2 grid grid-cols-4 gap-2 sm:gap-3">
              {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => {
                const entry = highlights[index];
                return (
                  <li key={entry?.game.id || index} className="min-w-0">
                    {entry ? (
                      <Link href={gameHref(entry.game.id)} className="block rounded-[calc(var(--r-card)-4px)]" title={entry.game.title}>
                        <Poster src={entry.game.image_url} title={entry.game.title} className="w-full press:scale-[0.97]" />
                      </Link>
                    ) : mine ? (
                      <button
                        type="button"
                        onClick={() => setEditingFavorites(true)}
                        aria-label="Escolher um favorito"
                        className="grid aspect-[3/4] w-full place-items-center rounded-[calc(var(--r-card)-4px)] bg-fill-4 text-label-2 shadow-[inset_0_0_0_1px_var(--separator)] transition-colors hover:bg-fill-3 hover:text-label"
                      >
                        <Plus aria-hidden className="size-6" />
                      </button>
                    ) : (
                      <span aria-hidden className="block aspect-[3/4] w-full rounded-[calc(var(--r-card)-4px)] bg-fill-4" />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )
      )}

      {frontier === 1 && <SectionSkeleton className="h-[7.25rem]" />}
      {frontier > 1 && numbers && (
        <section aria-label="Números do diário" className="card">
          <dl className="grid grid-cols-3 divide-x divide-separator">
            <Stat value={numbers.games_this_year} label={`Jogos ${year}`} />
            <Stat value={numbers.finished} label="Zerados" />
            <Stat
              value={numbers.average_rating ? formatAverage(numbers.average_rating) : "–"}
              label="Nota média"
              icon={numbers.average_rating ? <Star aria-hidden className="size-4 fill-current text-accent-text" strokeWidth={0} /> : undefined}
            />
          </dl>
          <p className="tabular hairline-t px-4 py-2.5 text-center text-footnote text-label-2">
            {numbers.followers} {numbers.followers === 1 ? "seguidor" : "seguidores"} · {numbers.following} seguindo · {numbers.logs}{" "}
            {numbers.logs === 1 ? "registro" : "registros"} · {numbers.reviews} {numbers.reviews === 1 ? "resenha" : "resenhas"}
          </p>
        </section>
      )}

      {frontier === 2 && <SectionSkeleton className="h-[21rem]" />}
      {frontier > 2 && diary.data && (
        <section aria-label="Diário recente">
          <SectionHeader
            title="Diário recente"
            action={
              mine && (
                <Link href="/diario" className={textAction}>
                  Ver tudo
                </Link>
              )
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
                  message={mine ? "Registre o que você jogou para montar seu diário." : "Esta pessoa ainda não tem registros que você possa ver."}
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
              mine && (
                <Link href="/diario?aba=listas" className={textAction}>
                  Ver todas
                </Link>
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
                  message="Junte jogos por tema, ranqueados ou não."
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

      {mine && <FavoritesEditor open={editingFavorites} onOpenChange={setEditingFavorites} />}
      <LogDetailSheet entry={detail.entry} onClose={detail.close} />
    </div>
  );
});
