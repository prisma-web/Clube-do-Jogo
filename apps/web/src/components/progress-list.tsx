"use client";
import { clubParticipantIds } from "@/lib/club-participants";
import { useClub } from "@/components/club-provider";

import { useMemo, useState } from "react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { CheckCircle2, ChevronDown, Circle, PlayCircle } from "lucide-react";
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
import { Button } from "./ui/button";
import { Notice } from "./ui/form";
import { useQuietOptimistic } from "./ui/optimistic";
import { Segmented } from "./ui/segmented";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";
import { Switch } from "./ui/switch";
import { useToast } from "./ui/toast";
import { cn } from "@/lib/utils";
import { RatingDisplay, RatingSlider } from "./rating-slider";
import { ProgressConfirmationDialog } from "./progress-confirmation-dialog";

const statusMeta: Record<
  ProgressStatus,
  { label: string; icon: typeof Circle; color: string }
> = {
  not_started: { label: "Não iniciado", icon: Circle, color: "text-label-2" },
  started: { label: "Comecei", icon: PlayCircle, color: "tone-info tone-text" },
  finished: { label: "Finalizado", icon: CheckCircle2, color: "tone-positive tone-text" },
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
  const { user, profile, isDemo } = useApp();
  const toast = useToast();
  const optimistic = useQuietOptimistic();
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
  const [progressParent] = useAutoAnimate<HTMLUListElement>({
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

  async function updateStatus(status: ProgressStatus, announce = true) {
    if (snapshotMonth || !query.data) return;
    const existing = query.data.find((item) => item.user_id === user!.id);
    const previousStatus = existing?.status || "not_started";
    // Voltar a "Não iniciado" apaga datas e nota: o alerta já confirmou e não há como desfazer.
    const announceUndo = () => {
      if (!announce) return;
      toast.show({
        message: `Marcado como “${statusMeta[status].label}”`,
        undo: status === "not_started" ? undefined : () => void updateStatus(previousStatus, false),
      });
    };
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
      announceUndo();
      return;
    }
    let changedElsewhere = false;
    const saved = await optimistic(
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
    if (saved) announceUndo();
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
      return;
    }
    await optimistic(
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
  }

  /** Avançar aplica na hora (com Desfazer); mudanças que apagam datas ou a nota pedem confirmação antes. */
  function requestStatus(status: ProgressStatus) {
    const current = mine?.status || "not_started";
    if (status === current || !ready) return;
    const losesData = status === "not_started" || (current === "finished" && status === "started");
    if (losesData) setPendingStatus(status);
    else void updateStatus(status);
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

  // Sem dados ainda: a geometria inteira fica reservada. Montar o cartão antes faria a lista do clube pular
  // quando a área da nota aparecesse.
  if (query.data === undefined && query.status !== "error")
    return (
      <DelayedSkeleton
        loading
        fallback={
          <div className="space-y-6" aria-label="Carregando progresso">
            <Skeleton className="h-[6.5rem] w-full rounded-card" />
            <div className="card divide-y divide-separator overflow-hidden">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex h-[3.75rem] items-center gap-3 px-4">
                  <Skeleton className="size-10 rounded-full" />
                  <Skeleton className="h-4 w-2/5" />
                </div>
              ))}
            </div>
          </div>
        }
      />
    );
  const locked = Boolean(snapshotMonth) || !ready;
  const finishedCount = progress.filter((item) => item.status === "finished").length;
  return (
    <div className="space-y-6">
      <section className="card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-headline text-label">Meu progresso</h2>
          {snapshotMonth && <span className="text-footnote text-label-2">Ciclo encerrado</span>}
        </div>
        {query.status === "error" && (
          <Notice
            tone="error"
            className="mt-3"
            action={
              <Button variant="gray" size="sm" onClick={() => void query.refresh()}>
                Tentar novamente
              </Button>
            }
          >
            {userErrorMessage(query.error, "Não foi possível carregar seu progresso.")}
          </Notice>
        )}
        {/* fieldset[disabled] trava os três botões enquanto meus dados não chegam (ou num ciclo encerrado). */}
        <fieldset
          disabled={locked}
          aria-busy={!ready && query.status !== "error"}
          className={cn("mt-3 min-w-0 border-0 p-0 transition-opacity", locked && "opacity-60")}
        >
          <Segmented
            label="Meu progresso"
            value={mine?.status || "not_started"}
            onChange={requestStatus}
            className="flex w-full"
            options={(Object.keys(statusMeta) as ProgressStatus[]).map((status) => {
              const MetaIcon = statusMeta[status].icon;
              return {
                value: status,
                label: (
                  <>
                    <MetaIcon aria-hidden className="size-4 shrink-0" />
                    <span className="truncate">{statusMeta[status].label}</span>
                  </>
                ),
              };
            })}
          />
        </fieldset>
        {mine?.status === "finished" && (
          <div className="mt-4 space-y-4 pt-4 hairline-t">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-subhead text-label-2">Minha nota</span>
              {mine.rating_mode === "detailed" && <RatingDisplay value={mine.rating ?? 0} className="text-body" />}
            </div>
            {mine.rating_mode !== "detailed" && (
              <RatingSlider
                value={mine.rating ?? 5}
                disabled={Boolean(snapshotMonth)}
                label="Minha nota"
                onCommit={(rating) => void saveRating(rating, "simple", null)}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 hairline-t">
              <div>
                <span className="block text-subhead text-label-2">Média do clube</span>
                <span className="block text-footnote text-label-2">
                  {ratedProgress.length
                    ? `${ratedProgress.length} ${ratedProgress.length === 1 ? "avaliação" : "avaliações"}`
                    : "Ainda sem avaliações"}
                </span>
              </div>
              {clubAverage !== null && <RatingDisplay value={clubAverage} className="text-body" />}
            </div>
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((open) => !open)}
              className="flex min-h-11 w-full items-center justify-between gap-3 pt-1 text-body text-accent-text hairline-t"
            >
              <span>Nota detalhada</span>
              <ChevronDown aria-hidden className={cn("size-5 transition-transform duration-200", detailsOpen && "rotate-180")} />
            </button>
            {detailsOpen && (
              <div className="space-y-4">
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <span className="text-body text-label">Avaliar por critério</span>
                  <Switch
                    label="Usar nota detalhada"
                    checked={mine.rating_mode === "detailed"}
                    disabled={Boolean(snapshotMonth)}
                    onCheckedChange={setDetailedMode}
                  />
                </div>
                {detailCriteria.map(({ key, label }) => {
                  const value = myDetails[key];
                  const enabled = value !== null;
                  return (
                    <div key={key} className="space-y-2 pt-3 hairline-t">
                      <div className="flex min-h-11 items-center justify-between gap-3">
                        <span className={cn("text-body", enabled ? "text-label" : "text-label-3")}>{label}</span>
                        <Switch
                          label={`Incluir ${label} na nota`}
                          checked={enabled}
                          disabled={
                            Boolean(snapshotMonth) ||
                            mine.rating_mode !== "detailed" ||
                            (enabled && enabledCriteria <= 1)
                          }
                          onCheckedChange={(checked) => setCriterion(key, checked ? (mine.rating ?? 5) : null)}
                        />
                      </div>
                      <RatingSlider
                        value={value ?? 0}
                        disabled={!enabled || mine.rating_mode !== "detailed" || Boolean(snapshotMonth)}
                        label={`Nota de ${label}`}
                        onCommit={(nextValue) => setCriterion(key, nextValue)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="min-h-48">
        <div className="mb-1.5 flex min-h-6 items-end justify-between gap-3 px-4">
          <h2 className="text-footnote font-medium uppercase tracking-wide text-label-2">Progresso do clube</h2>
          {query.data && <span className="text-footnote text-label-2">{formatFinishedCount(finishedCount)}</span>}
        </div>
        {query.status === "error" ? (
          <p className="card px-4 py-6 text-center text-subhead text-label-2">
            O progresso do clube aparecerá quando a conexão voltar.
          </p>
        ) : (
          <DelayedSkeleton
            loading={query.status === "loading"}
            fallback={
              <div className="card divide-y divide-separator overflow-hidden">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex h-[3.75rem] items-center gap-3 px-4">
                    <Skeleton className="size-10 rounded-full" />
                    <Skeleton className="h-4 w-2/5" />
                  </div>
                ))}
              </div>
            }
          >
            <div className="card overflow-hidden">
              <ul ref={progressParent} className="divide-y divide-separator">
                {progress.map((item) => {
                  const meta = statusMeta[item.status];
                  const Icon = meta.icon;
                  const dates = [
                    item.started_at && `Começou em ${formatShortDate(item.started_at)}`,
                    item.finished_at && `terminou em ${formatShortDate(item.finished_at)}`,
                  ].filter(Boolean);
                  return (
                    <li key={item.user_id} className="flex min-h-[3.75rem] min-w-0 items-center gap-3 px-4 py-2">
                      <Avatar
                        src={item.profile?.avatar_url}
                        crop={item.profile?.avatar_crop}
                        name={item.profile?.name}
                        className="size-10"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-body text-label">{item.profile?.name || "Membro"}</span>
                        {dates.length > 0 && (
                          <span className="block truncate text-footnote text-label-2">{dates.join(" · ")}</span>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <span className={cn("inline-flex items-center gap-1 text-footnote font-medium", meta.color)}>
                          <Icon aria-hidden className="size-4" />
                          {meta.label}
                        </span>
                        {item.rating !== null && (
                          <RatingDisplay value={Number(item.rating)} className="text-footnote text-label-2" />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </DelayedSkeleton>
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
