"use client";

import { Check, Plus } from "lucide-react";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, ButtonLink } from "@/components/ui/button";
import { useSignInHref } from "@/components/public-chrome";
import { Skeleton } from "@/components/ui/skeleton";
import { diaryKeys, fetchFollowGraph, type FollowGraph } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

export function useFollowGraph() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<FollowGraph>(
    diaryKeys.follows,
    () => (isDemo ? Promise.resolve({ following: [], followers: [] }) : fetchFollowGraph(supabase, userId!)),
    Boolean(userId),
    { staleTime: 60_000 },
  );
}

export const FollowButton = personal(function FollowButton({
  userId,
  name,
  size = "md",
  className,
}: {
  userId: string;
  name?: string | null;
  size?: "sm" | "md";
  className?: string;
}) {
  const { userId: me } = useDiary();
  const actions = useDiaryActions();
  const graph = useFollowGraph();
  const signIn = useSignInHref();
  const width = size === "sm" ? "w-[6.5rem]" : "w-[8.25rem]";
  if (!me)
    return (
      <ButtonLink href={signIn} size={size} aria-label={`Entrar para seguir ${name || "esta pessoa"}`} className={cn(width, "px-0", className)}>
        <Plus aria-hidden />
        Seguir
      </ButtonLink>
    );
  if (userId === me) return null;
  if (!graph.data) return <Skeleton className={cn("shrink-0 rounded-button", size === "sm" ? "h-8" : "h-11", width, className)} />;
  const following = graph.data.following.includes(userId);
  const followsMe = graph.data.followers.includes(userId);
  const person = name || "esta pessoa";
  return (
    <Button
      size={size}
      variant={following ? "gray" : "filled"}
      aria-pressed={following}
      aria-label={following ? `Seguindo ${person}. Deixar de seguir` : `Seguir ${person}`}
      title={!following && followsMe ? `${person} segue você` : undefined}
      onClick={() => void actions.setFollow({ id: userId, name }, !following)}
      className={cn(width, "px-0", className)}
    >
      {following ? <Check aria-hidden /> : <Plus aria-hidden />}
      {following ? "Seguindo" : "Seguir"}
    </Button>
  );
});
