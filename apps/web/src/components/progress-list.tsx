"use client";
import { clubParticipantIds } from "@/lib/club-participants";
import { useClub } from "@/components/club-provider";

import { useMemo, useState } from "react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Circle,
  PlayCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  Game,
  GameProgress,
  ProgressStatus,
  Profile,
  RatingCriterion,
  RatingDetails,
  RatingMode,
} from "@/lib/types";
import { formatFinishedCount, formatShortDate } from "@/lib/utils";
import {
  ProgressChangedError,
  saveProgressTransition,
  transitionProgress,
} from "@/lib/progress";
import { userErrorMessage } from "@/lib/user-errors";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Avatar } from "./ui/avatar";
import { ListSkeleton } from "./ui/skeleton";
import { RatingDisplay, RatingSlider } from "./rating-slider";
import { ProgressConfirmationDialog } from "./progress-confirmation-dialog";

const statusMeta: Record<
  ProgressStatus,
  { label: string; icon: typeof Circle; color: string }
> = {
  not_started: { label: "Não iniciado", icon: Circle, color: "text-zinc-500" },
  started: { label: "Comecei", icon: PlayCircle, color: "text-sky-400" },
  finished: {
    label: "Finalizado",
    icon: CheckCircle2,
    color: "text-emerald-400",
  },
};

const detailCriteria: Array<{ key: RatingCriterion; label: string }> = [
  { key: "graphics", label: "Gráficos" },
  { key: "gameplay", label: "Gameplay" },
  { key: "story", label: "História" },
  { key: "music", label: "Música" },
  { key: "fun", label: "Diversão" },
];

function detailsFrom(
  value: RatingDetails | null | undefined,
  fallback: number,
): RatingDetails {
  return Object.fromEntries(
    detailCriteria.map(({ key }) => {
      const stored = value?.[key];
      if (stored === null) return [key, null];
      return [
        key,
        typeof stored === "number" && Number.isFinite(stored)
          ? stored
          : fallback,
      ];
    }),
  ) as RatingDetails;
}

function detailsAverage(details: RatingDetails) {
  const values = detailCriteria
    .map(({ key }) => details[key])
    .filter((value): value is number => typeof value === "number");
  if (!values.length) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** A member's row; `stored` is false for members who have no game_progress row yet. */
type ProgressRow = GameProgress & { stored: boolean };

export function ProgressList({
  game,
  snapshotMonth,
}: {
  game: Game;
  snapshotMonth?: string;
}) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, profile, isDemo, runOptimistic, notify } = useApp();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<ProgressStatus | null>(
    null,
  );
  const query = useStaleQuery<ProgressRow[]>(
    `progress:${game.id}:${snapshotMonth || "latest"}`,
    async () => {
      if (isDemo) {
        const { demoProgress } = await import("@/lib/demo-data");
        return demoProgress.map((item) => ({
          ...item,
          game_id: game.id,
          stored: true,
        }));
      }
      if (snapshotMonth) {
        const { data, error } = await supabase
          .from("cycle_progress_snapshots")
          .select(
            "*, profile:profiles!cycle_progress_snapshots_user_id_fkey (id, name, avatar_url, avatar_crop)",
          )
          .eq("cycle_month", snapshotMonth)
          .eq("game_id", game.id);
        if (error) throw error;
        return ((data || []) as unknown as GameProgress[]).map((item) => ({
          ...item,
          stored: true,
        }));
      }
      const participantIds = await clubParticipantIds(
        supabase,
        clubId,
        user!.id,
      );
      const [
        { data: profiles, error: profilesError },
        { data: progress, error: progressError },
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, name, avatar_url, avatar_crop")
          .in("id", participantIds)
          .order("name"),
        supabase
          .from("game_progress")
          .select("*")
          .eq("game_id", game.id)
          .in("user_id", participantIds),
      ]);
      if (profilesError) throw profilesError;
      if (progressError) throw progressError;
      const progressMap = new Map(
        (progress || []).map((item) => [item.user_id, item]),
      );
      return (profiles as Profile[]).map((profile) => ({
        id: progressMap.get(profile.id)?.id || `new-${profile.id}`,
        user_id: profile.id,
        game_id: game.id,
        status: (progressMap.get(profile.id)?.status ||
          "not_started") as ProgressStatus,
        rating: progressMap.get(profile.id)?.rating ?? null,
        rating_mode: (progressMap.get(profile.id)?.rating_mode ||
          "simple") as RatingMode,
        rating_details: progressMap.get(profile.id)?.rating_details || null,
        started_at: progressMap.get(profile.id)?.started_at || null,
        finished_at: progressMap.get(profile.id)?.finished_at || null,
        profile,
        stored: progressMap.has(profile.id),
      }));
    },
  );
  const progress = query.data || [];
  // Until the member's own row is known, a status change would be built from nothing and erase
  // the stored rating and dates; the controls stay disabled while loading or after a failure.
  const ready = Boolean(query.data);
  const [progressParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const mine = progress.find((item) => item.user_id === user!.id);
  const ratedProgress = progress.filter((item) => item.rating !== null);
  const clubAverage = ratedProgress.length
    ? ratedProgress.reduce((total, item) => total + Number(item.rating), 0) /
      ratedProgress.length
    : null;

  function replaceMine(row: ProgressRow) {
    query.setData((current) => {
      const rows = current || [];
      return rows.some((item) => item.user_id === row.user_id)
        ? rows.map((item) => (item.user_id === row.user_id ? row : item))
        : [row, ...rows];
    });
  }

  async function updateStatus(status: ProgressStatus) {
    if (snapshotMonth || !query.data) return;
    const existing = query.data.find((item) => item.user_id === user!.id);
    const stored = existing?.stored ? existing : null;
    const now = new Date().toISOString();
    const values = transitionProgress(stored, status, now);
    const next: ProgressRow = existing
      ? { ...existing, ...values, stored: true }
      : {
          id: crypto.randomUUID(),
          user_id: user!.id,
          game_id: game.id,
          ...values,
          profile: profile ?? undefined,
          stored: true,
        };
    if (isDemo) {
      replaceMine(next);
      return;
    }
    let changedElsewhere = false;
    await runOptimistic(
      "Atualizando progresso…",
      () => replaceMine(next),
      () => {
        if (existing) replaceMine(existing);
        else
          query.setData((current) =>
            (current || []).filter((item) => item.user_id !== user!.id),
          );
      },
      () =>
        saveProgressTransition(supabase, {
          userId: user!.id,
          gameId: game.id,
          previous: stored,
          next: values,
          now,
        }).catch((error) => {
          changedElsewhere = error instanceof ProgressChangedError;
          throw error;
        }),
    );
    // After the rollback (a refresh started before it would be discarded as stale).
    if (changedElsewhere) void query.refresh();
  }

  async function saveRating(
    rating: number,
    mode: RatingMode,
    details: RatingDetails | null,
  ) {
    if (snapshotMonth || !mine) return;
    const previous = mine;
    const next = {
      ...previous,
      rating,
      rating_mode: mode,
      rating_details: details,
    };
    if (isDemo) {
      replaceMine(next);
      notify("Nota atualizada");
      return;
    }
    const saved = await runOptimistic(
      "Salvando nota…",
      () => replaceMine(next),
      () =>
        query.setData((current) =>
          (current || []).map((item) =>
            // Undo only if nothing newer replaced this optimistic value meanwhile.
            item.user_id === previous.user_id && item.rating === rating
              ? previous
              : item,
          ),
        ),
      () =>
        supabase
          .from("game_progress")
          .update({
            rating,
            rating_mode: mode,
            rating_details: details,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", user!.id)
          .eq("game_id", game.id),
    );
    if (saved) notify("Nota atualizada");
  }

  function setDetailedMode(enabled: boolean) {
    if (!mine) return;
    if (!enabled) {
      void saveRating(mine.rating ?? 5, "simple", null);
      return;
    }
    let details = detailsFrom(mine.rating_details, mine.rating ?? 5);
    if (!detailCriteria.some(({ key }) => details[key] !== null))
      details = detailsFrom(null, mine.rating ?? 5);
    void saveRating(detailsAverage(details), "detailed", details);
  }

  function setCriterion(key: RatingCriterion, value: number | null) {
    if (!mine) return;
    const details = {
      ...detailsFrom(mine.rating_details, mine.rating ?? 5),
      [key]: value,
    };
    void saveRating(detailsAverage(details), "detailed", details);
  }

  const myDetails = detailsFrom(mine?.rating_details, mine?.rating ?? 5);
  const enabledCriteria = detailCriteria.filter(
    ({ key }) => myDetails[key] !== null,
  ).length;

  return (
    <div className="space-y-4">
      <section className="progress-status-card rounded-2xl border border-white/8 bg-white/[0.025] p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold">Meu progresso</h2>
          {mine && (
            <span
              className={`text-xs font-bold ${statusMeta[mine.status].color}`}
            >
              {statusMeta[mine.status].label}
            </span>
          )}
        </div>
        {query.error && !query.data && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/15 bg-red-500/5 px-3 py-2.5 text-xs text-red-200">
            <span>
              {userErrorMessage(
                query.error,
                "Não foi possível carregar seu progresso.",
              )}
            </span>
            <button
              type="button"
              onClick={() => void query.refresh()}
              className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-zinc-200 transition hover:bg-white/15"
            >
              Tentar novamente
            </button>
          </div>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(Object.keys(statusMeta) as ProgressStatus[]).map((status) => {
            const MetaIcon = statusMeta[status].icon;
            return (
              <button
                key={status}
                disabled={
                  Boolean(snapshotMonth) ||
                  !ready ||
                  (mine?.status || "not_started") === status
                }
                aria-busy={!ready && !query.error}
                data-selected={mine?.status === status}
                onClick={() => setPendingStatus(status)}
                className={`progress-status-option flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-3 text-[10px] font-bold transition disabled:cursor-default ${mine?.status === status ? "border-violet-400/35 bg-violet-500/15 text-violet-200" : "border-white/8 bg-white/[0.025] text-zinc-500 enabled:hover:bg-white/5"}`}
              >
                <MetaIcon className="size-4" />
                <span className="max-w-full truncate whitespace-nowrap">
                  {statusMeta[status].label}
                </span>
              </button>
            );
          })}
        </div>
        {mine?.status === "finished" && (
          <div className="mt-4 space-y-4 border-t border-white/8 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="block text-xs font-bold text-zinc-400">
                Minha nota
              </span>
              {mine.rating_mode === "detailed" && (
                <RatingDisplay value={mine.rating ?? 0} className="text-sm" />
              )}
            </div>
            {mine.rating_mode !== "detailed" && (
              <RatingSlider
                value={mine.rating ?? 5}
                disabled={Boolean(snapshotMonth)}
                label="Minha nota"
                onCommit={(rating) => void saveRating(rating, "simple", null)}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3">
              <div>
                <span className="block text-xs font-bold text-zinc-400">
                  Média do clube
                </span>
                <span className="mt-0.5 block text-[10px] text-zinc-600">
                  {ratedProgress.length
                    ? `${ratedProgress.length} ${ratedProgress.length === 1 ? "avaliação" : "avaliações"}`
                    : "Ainda sem avaliações"}
                </span>
              </div>
              {clubAverage !== null && (
                <RatingDisplay value={clubAverage} className="text-sm" />
              )}
            </div>
            <button
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
              className="flex w-full items-center justify-between rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5 text-xs font-bold text-zinc-300 transition hover:bg-white/[0.055]"
            >
              <span>Nota detalhada</span>
              <ChevronDown
                className={`size-4 text-zinc-500 transition ${detailsOpen ? "rotate-180" : ""}`}
              />
            </button>
            {detailsOpen && (
              <div className="space-y-3 rounded-xl border border-white/8 bg-black/15 p-3">
                <label className="flex items-center justify-between gap-3 text-xs font-bold text-zinc-300">
                  <span>Usar nota detalhada</span>
                  <input
                    type="checkbox"
                    checked={mine.rating_mode === "detailed"}
                    disabled={Boolean(snapshotMonth)}
                    onChange={(event) => setDetailedMode(event.target.checked)}
                    className="size-4 accent-violet-500"
                  />
                </label>
                <div className="space-y-3 border-t border-white/8 pt-3">
                  {detailCriteria.map(({ key, label }) => {
                    const value = myDetails[key];
                    const enabled = value !== null;
                    return (
                      <div key={key} className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <span
                            className={`text-xs font-bold ${enabled ? "text-zinc-300" : "text-zinc-600"}`}
                          >
                            {label}
                          </span>
                          <label className="inline-flex items-center gap-2 text-[10px] font-bold text-zinc-500">
                            <span>Incluir</span>
                            <input
                              type="checkbox"
                              checked={enabled}
                              disabled={
                                Boolean(snapshotMonth) ||
                                mine.rating_mode !== "detailed" ||
                                (enabled && enabledCriteria <= 1)
                              }
                              onChange={(event) =>
                                setCriterion(
                                  key,
                                  event.target.checked
                                    ? (mine.rating ?? 5)
                                    : null,
                                )
                              }
                              className="size-3.5 accent-violet-500"
                            />
                          </label>
                        </div>
                        <RatingSlider
                          value={value ?? 0}
                          disabled={
                            !enabled ||
                            mine.rating_mode !== "detailed" ||
                            Boolean(snapshotMonth)
                          }
                          label={`Nota de ${label}`}
                          onCommit={(nextValue) => setCriterion(key, nextValue)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="club-progress-card rounded-2xl border border-white/8 bg-white/[0.025] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold">Progresso do clube</h2>
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">
            {formatFinishedCount(
              progress.filter((item) => item.status === "finished").length,
            )}
          </span>
        </div>
        {query.isInitialLoading ? (
          <ListSkeleton count={4} />
        ) : query.error && !query.data ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            O progresso do clube aparecerá quando a conexão voltar.
          </p>
        ) : (
          <div ref={progressParent} className="space-y-2">
            {progress.map((item) => {
              const meta = statusMeta[item.status];
              const Icon = meta.icon;
              return (
                <article
                  key={item.user_id}
                  className="progress-person flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.07] bg-black/[0.12] p-3"
                >
                  <Avatar
                    src={item.profile?.avatar_url}
                    crop={item.profile?.avatar_crop}
                    name={item.profile?.name}
                    className="size-10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xs font-extrabold">
                        {item.profile?.name || "Membro"}
                      </span>
                      {item.rating !== null && (
                        <RatingDisplay
                          value={Number(item.rating)}
                          className="shrink-0 text-[10px]"
                        />
                      )}
                    </div>
                    <div className="mt-1.5 flex min-w-0 flex-wrap gap-x-3 gap-y-1.5 text-[10px] font-semibold text-zinc-500">
                      {item.started_at && (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <CalendarClock className="size-3.5 text-sky-400" />
                          {formatShortDate(item.started_at)}
                        </span>
                      )}
                      {item.finished_at && (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <CalendarCheck2 className="size-3.5 text-emerald-400" />
                          {formatShortDate(item.finished_at)}
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-bold ${meta.color}`}
                  >
                    <Icon className="size-3.5" />
                    <span className="hidden min-[360px]:inline">
                      {meta.label}
                    </span>
                  </span>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <ProgressConfirmationDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => {
          if (!open) setPendingStatus(null);
        }}
        game={game}
        currentStatus={mine?.status || "not_started"}
        targetStatus={pendingStatus || "not_started"}
        onConfirm={() => {
          if (pendingStatus && ready) void updateStatus(pendingStatus);
          setPendingStatus(null);
        }}
      />
    </div>
  );
}
