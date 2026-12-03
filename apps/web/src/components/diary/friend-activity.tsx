"use client";

import { useState } from "react";
import { UserRoundPlus, UsersRound } from "lucide-react";
import { loadedTail, type FollowSuggestion, type FriendActivityItem, type FriendActivityPage } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { ActivityCard } from "@/components/home/activity-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  diaryErrorMessage,
  diaryKeys,
  fetchFollowSuggestions,
  fetchFriendActivity,
} from "@/lib/diary";
import { FollowButton } from "./follow-button";
import { profileHref } from "./parts";
import { personal, useDiary } from "./scope";

const activityKey = (item: FriendActivityItem) => `${item.kind}:${item.id}`;

function keepOlderActivity(fresh: FriendActivityPage, current: FriendActivityPage | undefined): FriendActivityPage {
  if (!current || !fresh.next_before) return fresh;
  const tail = loadedTail(fresh.items, current.items, activityKey);
  return tail.length ? { ...fresh, items: [...fresh.items, ...tail], next_before: current.next_before } : fresh;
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
      <h3 className="list-title mb-1.5 px-4">Pessoas dos seus clubes</h3>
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

export const FriendActivity = personal(function FriendActivity() {
  const { supabase, userId, isDemo } = useDiary();
  const { show } = useToast();
  const feed = useStaleQuery<FriendActivityPage>(
    diaryKeys.friends,
    () => (isDemo ? Promise.resolve({ items: [], following_count: 0, next_before: null }) : fetchFriendActivity(supabase)),
    Boolean(userId),
    { isEmpty: (page) => page.items.length === 0, merge: keepOlderActivity },
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const items = feed.data?.items || [];
  const nextBefore = feed.data?.next_before ?? null;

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
