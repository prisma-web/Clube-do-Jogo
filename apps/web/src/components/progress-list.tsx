"use client";

import { useMemo } from "react";
import { CheckCircle2, Circle, PlayCircle } from "lucide-react";
import { clubParticipantIds } from "@/lib/club-participants";
import { useClub } from "@/components/club-provider";
import { createClient } from "@/lib/supabase/client";
import type { GameProgress, Profile, ProgressStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Stars } from "./diary/stars";
import { PersonAvatar, PersonLink } from "./person-link";
import { Button } from "./ui/button";
import { Counts } from "./ui/counts";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";

export const progressMeta: Record<ProgressStatus, { label: string; icon: typeof Circle; tone: string | null }> = {
  not_started: { label: "Não começou", icon: Circle, tone: null },
  started: { label: "Jogando", icon: PlayCircle, tone: "tone-info" },
  finished: { label: "Finalizou", icon: CheckCircle2, tone: "tone-positive" },
};

export interface ClassProgressRow {
  user_id: string;
  status: ProgressStatus;
  rating: number | null;
  profile: Pick<Profile, "id" | "name" | "avatar_url" | "avatar_crop">;
}

const order: Record<ProgressStatus, number> = { finished: 0, started: 1, not_started: 2 };

function sortRows(rows: ClassProgressRow[]) {
  return rows.sort(
    (left, right) =>
      order[left.status] - order[right.status] ||
      (left.profile.name || "").localeCompare(right.profile.name || "", "pt-BR"),
  );
}

export function useViewerFinishedGameIds(gameId: string | null | undefined): string[] {
  const { user } = useApp();
  const progress = useClassProgress(gameId);
  return useMemo(
    () => (gameId && progress.data?.some((row) => row.user_id === user?.id && row.status === "finished") ? [gameId] : []),
    [gameId, progress.data, user?.id],
  );
}

export function useClassProgress(gameId: string | null | undefined, snapshotMonth?: string) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, isDemo } = useApp();
  return useStaleQuery<ClassProgressRow[]>(
    `class-progress:${gameId}:${snapshotMonth || "live"}`,
    async () => {
      if (isDemo) {
        const { demoProgress } = await import("@/lib/demo-data");
        return sortRows(
          demoProgress.map((item) => ({
            user_id: item.user_id,
            status: item.status,
            rating: item.rating ?? null,
            profile: item.profile || { id: item.user_id, name: "Membro", avatar_url: null },
          })),
        );
      }
      if (snapshotMonth) {
        const { data, error } = await supabase
          .from("cycle_progress_snapshots")
          .select(
            "user_id, status, rating, profile:profiles!cycle_progress_snapshots_user_id_fkey (id, name, avatar_url, avatar_crop)",
          )
          .eq("cycle_month", snapshotMonth)
          .eq("game_id", gameId!);
        if (error) throw error;
        return sortRows(
          ((data || []) as unknown as GameProgress[]).map((item) => ({
            user_id: item.user_id,
            status: item.status,
            rating: item.rating ?? null,
            profile: item.profile || { id: item.user_id, name: "Membro", avatar_url: null },
          })),
        );
      }
      const participantIds = await clubParticipantIds(supabase, clubId, user!.id);
      const [{ data: profiles, error: profilesError }, { data: progress, error: progressError }] = await Promise.all([
        supabase.from("profiles").select("id, name, avatar_url, avatar_crop").in("id", participantIds),
        supabase
          .from("game_progress")
          .select("user_id, status, rating")
          .eq("game_id", gameId!)
          .in("user_id", participantIds),
      ]);
      if (profilesError) throw profilesError;
      if (progressError) throw progressError;
      const byUser = new Map(
        ((progress || []) as Array<Pick<GameProgress, "user_id" | "status" | "rating">>).map((item) => [
          item.user_id,
          item,
        ]),
      );
      return sortRows(
        (profiles as Profile[]).map((profile) => ({
          user_id: profile.id,
          status: byUser.get(profile.id)?.status || "not_started",
          rating: byUser.get(profile.id)?.rating ?? null,
          profile,
        })),
      );
    },
    Boolean(gameId && user),
  );
}

export function ProgressCounts({ finished, playing, className }: { finished: number; playing: number; className?: string }) {
  if (!finished && !playing) return <p className={cn("text-footnote text-label-2", className)}>Ninguém começou ainda</p>;
  return (
    <Counts
      className={className}
      items={[
        { value: finished, label: finished === 1 ? "finalizou" : "finalizaram" },
        { value: playing, label: "jogando" },
      ]}
    />
  );
}

export function ProgressSummary({ rows, className }: { rows: readonly ClassProgressRow[] | undefined; className?: string }) {
  const count = (status: ProgressStatus) => rows?.filter((row) => row.status === status).length ?? 0;
  return (
    <div className={cn("min-h-[2.375rem]", className)}>
      {rows && <ProgressCounts finished={count("finished")} playing={count("started")} />}
    </div>
  );
}

function ProgressRows({ count }: { count: number }) {
  return (
    <div className="divide-y divide-separator" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex h-[calc(3.25rem+1px)] items-center gap-3 px-4">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function ProgressList({
  gameId,
  snapshotMonth,
  expected = 3,
}: {
  gameId: string;
  snapshotMonth?: string;
  expected?: number;
}) {
  const { user } = useApp();
  const query = useClassProgress(gameId, snapshotMonth);
  if (query.status === "error" && !query.data)
    return (
      <div className="flex min-h-[3.25rem] items-center justify-between gap-3 px-4 pb-3">
        <p className="text-subhead text-label-2">Não foi possível carregar o progresso.</p>
        <Button variant="gray" size="sm" onClick={() => void query.refresh()}>
          Tentar de novo
        </Button>
      </div>
    );
  if (!query.data)
    return <DelayedSkeleton loading fallback={<ProgressRows count={Math.min(Math.max(expected, 1), 12)} />} />;
  if (!query.data.length)
    return <p className="px-4 pb-4 text-subhead text-label-2">Ninguém registrou este jogo no ciclo.</p>;
  return (
    <ul className="divide-y divide-separator">
      {query.data.map((row) => {
        const meta = progressMeta[row.status];
        const Icon = meta.icon;
        const rating = row.rating ? Math.max(1, Math.round(Number(row.rating))) : null;
        return (
          <li key={row.user_id} className="flex min-h-[3.25rem] min-w-0 items-center gap-3 px-4 py-1.5">
            <PersonAvatar
              person={{ ...row.profile, id: row.user_id }}
              decorative
              avatarClassName="size-9 text-[11px]"
            />
            <span className="min-w-0 flex-1 truncate text-body text-label">
              <PersonLink person={{ ...row.profile, id: row.user_id }} />
              {row.user_id === user?.id && <span className="text-label-2"> (você)</span>}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-footnote font-medium",
                  meta.tone ? cn(meta.tone, "tone-text") : "text-label-2",
                )}
              >
                <Icon aria-hidden className="size-4" />
                {meta.label}
              </span>
              {rating && <Stars rating={rating} compact size="sm" />}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
