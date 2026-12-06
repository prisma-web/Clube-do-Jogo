"use client";

import { fetchFollowGraph, type FollowGraph } from "@clube-do-jogo/data";
import { followActionLabel, followLabels, followState, isFollowActive, type FollowState } from "@clube-do-jogo/domain";
import { Check, Clock, Lock, Plus } from "lucide-react";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { overMediaPill } from "@/components/game-hero";
import { Button, ButtonLink } from "@/components/ui/button";
import { useSignInHref } from "@/components/public-chrome";
import { Skeleton } from "@/components/ui/skeleton";
import { diaryKeys } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

export const followPill = cn(overMediaPill, "hit h-9 w-[5.75rem] justify-center px-0 text-subhead");

export function useFollowGraph() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<FollowGraph>(
    diaryKeys.follows,
    () => (isDemo ? Promise.resolve({ following: [], followers: [], requested: [] }) : fetchFollowGraph(supabase, userId!)),
    Boolean(userId),
    { staleTime: 60_000 },
  );
}

function useFollowState(userId: string, locked: boolean | undefined) {
  const graph = useFollowGraph();
  if (!graph.data) return null;
  return followState({ following: graph.data.following.includes(userId), requested: graph.data.requested.includes(userId), locked });
}

export const FollowPill = personal(function FollowPill({ userId, name, locked }: { userId: string; name: string; locked?: boolean }) {
  const { userId: me } = useDiary();
  const actions = useDiaryActions();
  const state = useFollowState(userId, locked);
  const signIn = useSignInHref();
  if (!me)
    return (
      <Link href={signIn} aria-label={`Entrar para seguir ${name}`} className={followPill}>
        {followLabels.open}
      </Link>
    );
  if (!state) return <span aria-hidden className={followPill} />;
  const active = isFollowActive(state);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={followActionLabel(state, name)}
      onClick={() => void actions.setFollow({ id: userId, name, locked }, !active)}
      className={cn(followPill, active && "text-[rgb(255_255_255/0.75)]")}
    >
      {followLabels[state]}
    </button>
  );
});

const followIcons: Record<FollowState, typeof Plus> = { open: Plus, locked: Lock, requested: Clock, following: Check };

export const FollowButton = personal(function FollowButton({
  userId,
  name,
  locked,
  size = "md",
  className,
}: {
  userId: string;
  name?: string | null;
  locked?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const { userId: me } = useDiary();
  const actions = useDiaryActions();
  const graph = useFollowGraph();
  const state = useFollowState(userId, locked);
  const signIn = useSignInHref();
  const small = size === "sm";
  const asks = locked || state === "requested";
  const width = small ? (asks ? "w-[8.5rem]" : "w-[6.5rem]") : asks ? "w-[12rem]" : "w-[8.25rem]";
  const person = name || "esta pessoa";
  const content = (current: FollowState) => {
    const Icon = followIcons[current];
    return (
      <>
        {!(small && asks) && <Icon aria-hidden />}
        {followLabels[current]}
      </>
    );
  };
  if (!me)
    return (
      <ButtonLink href={signIn} size={size} aria-label={`Entrar para seguir ${person}`} className={cn(width, "px-0", className)}>
        {content(locked ? "locked" : "open")}
      </ButtonLink>
    );
  if (userId === me) return null;
  if (!state) return <Skeleton className={cn("shrink-0 rounded-button", small ? "h-8" : "h-11", width, className)} />;
  const active = isFollowActive(state);
  return (
    <Button
      size={size}
      variant={active ? "gray" : "filled"}
      aria-pressed={active}
      aria-label={followActionLabel(state, person)}
      title={!active && graph.data?.followers.includes(userId) ? `${person} segue você` : undefined}
      onClick={() => void actions.setFollow({ id: userId, name, locked }, !active)}
      className={cn(width, "px-0", className)}
    >
      {content(state)}
    </Button>
  );
});
