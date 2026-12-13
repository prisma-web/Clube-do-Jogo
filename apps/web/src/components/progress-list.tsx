"use client";

import { useMemo } from "react";
import { CheckCircle2, Circle, PlayCircle } from "lucide-react";
import { CLUB_PROGRESS_EMPTY, CLUB_PROGRESS_LABELS, progressCountItems, progressCounts } from "@clube-do-jogo/domain";
import { useClassProgress as useSharedClassProgress } from "@clube-do-jogo/client";
import type { Profile, ProgressStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAppPick } from "./app-provider";
import { Stars } from "./diary/stars";
import { PersonAvatar, PersonLink } from "./person-link";
import { Button } from "./ui/button";
import { Counts } from "./ui/counts";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";

export const progressMeta: Record<ProgressStatus, { label: string; icon: typeof Circle; tone: string | null }> = {
  not_started: { label: CLUB_PROGRESS_LABELS.not_started, icon: Circle, tone: null },
  started: { label: CLUB_PROGRESS_LABELS.started, icon: PlayCircle, tone: "tone-info" },
  finished: { label: CLUB_PROGRESS_LABELS.finished, icon: CheckCircle2, tone: "tone-positive" },
};

export interface ClassProgressRow {
  user_id: string;
  status: ProgressStatus;
  rating: number | null;
  profile: Pick<Profile, "id" | "name" | "avatar_url" | "avatar_crop">;
}

export function useViewerFinishedGameIds(gameId: string | null | undefined): string[] {
  const { user } = useAppPick("user");
  const progress = useClassProgress(gameId);
  return useMemo(
    () => (gameId && progress.data?.some((row) => row.user_id === user?.id && row.status === "finished") ? [gameId] : []),
    [gameId, progress.data, user?.id],
  );
}

export function useClassProgress(gameId: string | null | undefined, snapshotMonth?: string) {
  const { data: progress, error, refetch } = useSharedClassProgress(gameId, snapshotMonth ?? "", Boolean(snapshotMonth));
  const data = useMemo<ClassProgressRow[] | undefined>(
    () =>
      progress?.map((item) => ({
        user_id: item.user_id,
        status: item.status,
        rating: item.rating ?? null,
        profile: item.profile || { id: item.user_id, name: "Membro", avatar_url: null },
      })),
    [progress],
  );
  return { data, error, refetch };
}

export function ProgressCounts({ finished, playing, className }: { finished: number; playing: number; className?: string }) {
  const items = progressCountItems(finished, playing);
  if (!items) return <p className={cn("text-footnote text-label-2", className)}>{CLUB_PROGRESS_EMPTY}</p>;
  return <Counts className={className} items={items} />;
}

export function ProgressSummary({ rows, className }: { rows: readonly ClassProgressRow[] | undefined; className?: string }) {
  return (
    <div className={cn("min-h-[2.375rem]", className)}>
      {rows && <ProgressCounts {...progressCounts(rows)} />}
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
  const { user } = useAppPick("user");
  const query = useClassProgress(gameId, snapshotMonth);
  if (query.error && !query.data)
    return (
      <div className="flex min-h-[3.25rem] items-center justify-between gap-3 px-4 pb-3">
        <p className="text-subhead text-label-2">Não foi possível carregar o progresso.</p>
        <Button variant="gray" size="sm" onClick={() => void query.refetch()}>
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
              <Stars rating={row.rating} size="sm" />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
