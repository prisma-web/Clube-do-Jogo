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
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";

/**
 * Progress of the class on the game of a cycle, read-only. Nobody types it here: each member's diary
 * (status and rating) is projected into `game_progress` by the database, and a closed cycle keeps the
 * copy taken at closing (`cycle_progress_snapshots`).
 */

export const progressMeta: Record<ProgressStatus, { label: string; icon: typeof Circle; tone: string | null }> = {
  not_started: { label: "Não começou", icon: Circle, tone: null },
  started: { label: "Jogando", icon: PlayCircle, tone: "tone-info" },
  finished: { label: "Finalizou", icon: CheckCircle2, tone: "tone-positive" },
};

/** One member of the class with what their diary says about the cycle's game. */
export interface ClassProgressRow {
  user_id: string;
  status: ProgressStatus;
  /** Half stars, 1–10 (older rows may carry a decimal 0–10 slider value). */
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

/**
 * The class's progress on `gameId`: the live projection for the open cycle, or the snapshot of a closed
 * one (`snapshotMonth`). One cache entry per game and cycle, shared by the hero's avatars and the list.
 */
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

/** "2 finalizaram · 3 jogando" (or null when nobody started). */
export function progressSummary(rows: readonly ClassProgressRow[]) {
  const finished = rows.filter((row) => row.status === "finished").length;
  const started = rows.filter((row) => row.status === "started").length;
  if (!finished && !started) return null;
  return [
    finished && `${finished} ${finished === 1 ? "finalizou" : "finalizaram"}`,
    started && `${started} jogando`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The one-line count above the list; its line is kept while the class loads. */
export function ProgressSummaryLine({ rows }: { rows: readonly ClassProgressRow[] | undefined }) {
  return (
    <p className="-mt-1 min-h-[1lh] px-4 pb-2 text-subhead text-label-2">
      {rows ? progressSummary(rows) || "Ninguém começou ainda" : "\u00a0"}
    </p>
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

/** Each member with the status and rating their diary gives the cycle's game. Rows of a card. */
export function ProgressList({
  gameId,
  snapshotMonth,
  expected = 3,
}: {
  gameId: string;
  snapshotMonth?: string;
  /** Rows to reserve while loading (the club's member count, when known), so nothing below moves. */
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
