"use client";

import { useState } from "react";
import { ListOrdered, UserRoundPlus, UsersRound } from "lucide-react";
import { GAME_STATUS_LABELS, loadedTail, type FollowSuggestion, type FriendActivityItem, type FriendActivityPage } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  countGames,
  diaryErrorMessage,
  diaryKeys,
  fetchFollowSuggestions,
  fetchFriendActivity,
  formatAgo,
  listPath,
} from "@/lib/diary";
import { FollowButton } from "./follow-button";
import { CoverStrip } from "./lists";
import { LogMarks, ReviewText, gameHref, profileHref } from "./parts";
import { personal, useDiary } from "./scope";

const activityKey = (item: FriendActivityItem) => `${item.kind}:${item.id}`;

/**
 * A refreshed first page keeps the older pages loaded with "Carregar mais", stitched after the
 * fresh page's last row (dropped when that row is gone, so there is never a gap).
 */
function keepOlderActivity(fresh: FriendActivityPage, current: FriendActivityPage | undefined): FriendActivityPage {
  if (!current || !fresh.next_before) return fresh;
  const tail = loadedTail(fresh.items, current.items, activityKey);
  return tail.length ? { ...fresh, items: [...fresh.items, ...tail], next_before: current.next_before } : fresh;
}

function Byline({ item, verb }: { item: FriendActivityItem; verb: string }) {
  return (
    <p className="flex min-w-0 items-baseline gap-1.5 text-subhead text-label-2">
      {/* Name and verb wrap as one sentence: on a 360 px phone a truncated name next to "criou uma lista" kept
          only "Ana Ri…". */}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <Link href={profileHref(item.user.id)} className="font-semibold text-label">
          {item.user.name}
        </Link>{" "}
        {verb}
      </span>
      <time dateTime={item.created_at} className="tabular shrink-0 text-footnote text-label-2">
        {formatAgo(item.created_at)}
      </time>
    </p>
  );
}

function ActivityCard({ item, viewerId }: { item: FriendActivityItem; viewerId: string | null }) {
  const avatar = (
    <Link href={profileHref(item.user.id)} aria-hidden tabIndex={-1} className="shrink-0">
      <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} className="size-10" />
    </Link>
  );
  if (item.kind === "list")
    return (
      <li className="flex gap-3 px-4 py-3.5">
        {avatar}
        <div className="min-w-0 flex-1">
          <Byline item={item} verb="criou uma lista" />
          <Link href={listPath(item.list.id)} className="mt-2 block rounded-control bg-fill-4 p-3 transition-colors hover:bg-fill-3">
            <CoverStrip covers={item.list.covers.map((cover) => ({ id: cover.game_id, title: cover.title, image_url: cover.image_url }))} className="max-w-64" />
            <span className="mt-2.5 block truncate text-headline text-label">{item.list.title}</span>
            <span className="mt-0.5 flex items-center gap-2 text-footnote text-label-2">
              <span className="tabular">{countGames(item.list.item_count)}</span>
              {item.list.ranked && (
                <span className="inline-flex items-center gap-1">
                  <ListOrdered aria-hidden className="size-3.5" />
                  Ranqueada
                </span>
              )}
            </span>
          </Link>
        </div>
      </li>
    );
  const { log, game } = item;
  return (
    <li className="flex gap-3 px-4 py-3.5">
      {avatar}
      <div className="min-w-0 flex-1">
        <Byline item={item} verb={log.replay ? "rejogou" : log.review ? "resenhou" : "registrou"} />
        <div className="mt-1.5 flex min-w-0 gap-3">
          <div className="min-w-0 flex-1">
            <Link href={gameHref(game.id)} className="block text-headline text-label [overflow-wrap:anywhere]">
              {game.title}
              {game.release_year ? <span className="tabular ml-1.5 text-footnote font-normal text-label-2">{game.release_year}</span> : null}
            </Link>
            <span className="mt-1 flex min-h-[1.125rem] flex-wrap items-center gap-x-2 gap-y-0.5">
              <LogMarks log={{ ...log, review: null }} />
              {log.status_after && <span className="text-footnote text-label-2">{GAME_STATUS_LABELS[log.status_after]}</span>}
              {log.platform && <span className="truncate text-footnote text-label-2">{log.platform}</span>}
            </span>
          </div>
          <Link href={gameHref(game.id)} aria-hidden tabIndex={-1} className="shrink-0 self-start">
            <Poster src={game.image_url} title={game.title} thumb className="w-14" />
          </Link>
        </div>
        {/* Under the cover, on the full width of the card: room for the text and for the spoiler mask. */}
        {log.review && <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" />}
      </div>
    </li>
  );
}

function FeedSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-busy="true" aria-label="Carregando atividade">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex gap-3 px-4 py-3.5">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <Skeleton className="aspect-[3/4] w-14 rounded-[8px]" />
        </div>
      ))}
    </div>
  );
}

function Suggestions({ people }: { people: readonly FollowSuggestion[] }) {
  return (
    <section aria-label="Sugestões de quem seguir">
      <h3 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">Pessoas dos seus clubes</h3>
      <ul className="card divide-y divide-separator overflow-hidden">
        {people.map((person) => (
          <li key={person.id} className="flex min-h-[4rem] items-center gap-3 px-4 py-2">
            <Link href={profileHref(person.id)} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-label">{person.name}</span>
                <span className="block truncate text-footnote text-label-2">
                  {person.follows_me ? "Segue você · " : ""}
                  {person.club_names.slice(0, 2).join(", ") || "Clube em comum"}
                </span>
              </span>
            </Link>
            <FollowButton userId={person.id} name={person.name} size="sm" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Atividade › Amigos: what the people you follow logged, rated, reviewed or listed, newest first,
 * paginated with `friend_activity(before, page_size)`. With nothing to show it offers people from
 * your clubs to follow (`follow_suggestions`); following one refreshes the feed in place.
 */
export const FriendActivity = personal(function FriendActivity() {
  const { supabase, userId, isDemo } = useDiary();
  const { show } = useToast();
  const feed = useStaleQuery<FriendActivityPage>(
    diaryKeys.friends,
    () => (isDemo ? Promise.resolve({ items: [], following_count: 0, next_before: null }) : fetchFriendActivity(supabase)),
    Boolean(userId),
    { isEmpty: (page) => page.items.length === 0, merge: keepOlderActivity },
  );
  // Older pages live in the cached feed too, so Back from a game or a profile finds the same rows.
  const [loadingMore, setLoadingMore] = useState(false);
  const items = feed.data?.items || [];
  const nextBefore = feed.data?.next_before ?? null;

  // Suggestions show when there is nothing in the feed, and stay for the rest of the visit so
  // the rows under the finger do not disappear when the feed fills in.
  const [wanted, setWanted] = useState(false);
  if (!wanted && feed.status === "empty") setWanted(true);
  const suggestions = useStaleQuery<FollowSuggestion[]>(
    diaryKeys.suggestions,
    () => (isDemo ? Promise.resolve([]) : fetchFollowSuggestions(supabase)),
    Boolean(userId) && wanted,
    { staleTime: 120_000 },
  );

  async function loadMore() {
    if (!nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchFriendActivity(supabase, nextBefore);
      feed.setData((current) => {
        if (!current) return page;
        const seen = new Set(current.items.map(activityKey));
        return { ...current, items: [...current.items, ...page.items.filter((item) => !seen.has(activityKey(item)))], next_before: page.next_before };
      });
    } catch (error) {
      show({ message: diaryErrorMessage(error, "Não foi possível carregar mais atividade."), tone: "error" });
    } finally {
      setLoadingMore(false);
    }
  }

  // Suggestions sit above the feed: with an empty feed, wait for them so nothing is pushed down later.
  const suggestionsPending = wanted && suggestions.data === undefined && suggestions.status !== "error";
  if (!feed.data || suggestionsPending)
    return feed.status === "error" ? (
      <EmptyState
        compact
        title="Não foi possível carregar"
        message={diaryErrorMessage(feed.error)}
        action={
          <Button variant="tinted" size="sm" onClick={() => void feed.refresh()}>
            Tentar de novo
          </Button>
        }
      />
    ) : (
      <FeedSkeleton />
    );

  const following = feed.data.following_count;
  return (
    <div className="space-y-6">
      {wanted && suggestions.data && suggestions.data.length > 0 && <Suggestions people={suggestions.data} />}
      {items.length > 0 ? (
        <>
          <ul className="card divide-y divide-separator overflow-hidden">
            {items.map((item) => (
              <ActivityCard key={activityKey(item)} item={item} viewerId={userId} />
            ))}
          </ul>
          {nextBefore && (
            <div className="flex justify-center">
              <Button variant="gray" loading={loadingMore} onClick={() => void loadMore()}>
                Carregar mais
              </Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          compact
          icon={following ? <UsersRound /> : <UserRoundPlus />}
          title={following ? "Nada novo por enquanto" : "Siga pessoas para ver o que elas jogam"}
          message={following ? undefined : "Registros, resenhas e listas de quem você segue aparecem aqui."}
        />
      )}
    </div>
  );
});
