"use client";

import {
  previewCycleUndo,
  readActiveCycleSummary,
  redoCycleChange,
  setScopedClubGame,
  undoCycleChange,
} from "@clube-do-jogo/data";
import { clubGameAdminLabels, clubGameConfirmParts, clubGameDescription, type ClubGamePhase } from "@clube-do-jogo/domain";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus2, ChevronRight, Crown, RefreshCw, RotateCcw, Undo2 } from "lucide-react";
import type { Game } from "@/lib/types";
import { useUrlDialog } from "@/hooks/use-url-state";
import { apiFetch } from "@/lib/api-client";
import { createDataPort } from "@/lib/supabase/client";
import { type ClubUndoPreview, useApp, useAppPick } from "./app-provider";
import type { Club } from "./club-context";
import { cn } from "@/lib/utils";
import { GameDialogPreview } from "./game-dialog-preview";
import { Button, IconButton } from "./ui/button";
import { Notice } from "./ui/form";
import { Sheet } from "./ui/sheet";

type ClubGameOps = Pick<
  ReturnType<typeof useApp>,
  "isAdmin" | "setClubGame" | "previewClubGameUndo" | "undoClubGameChange" | "redoClubGameChange"
> & { activeCycle: { game_id: string | null; game?: { title?: string | null } | null } | null };

function useTargetClubOps(
  club: Club | null | undefined,
  open: boolean,
): (ClubGameOps & { cycleLoaded: boolean; cycleError: boolean; retryCycle: () => void }) | null {
  const { runOptimistic, showError, refreshClubState, isDemo } = useAppPick("runOptimistic", "showError", "refreshClubState", "isDemo");
  const database = useMemo(() => (club ? createDataPort(club.id).database : null), [club]);
  const [activeCycle, setActiveCycle] = useState<ClubGameOps["activeCycle"]>(null);
  const [cycleLoaded, setCycleLoaded] = useState(false);
  const [cycleError, setCycleError] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  const retryCycle = useCallback(() => {
    setCycleError(false);
    setCycleLoaded(false);
    setLoadNonce((current) => current + 1);
  }, []);
  const fetchCycle = useCallback(async () => {
    if (!database) return null;
    return readActiveCycleSummary(database);
  }, [database]);
  const loadCycle = useCallback(async () => {
    const cycle = await fetchCycle();
    setActiveCycle(cycle);
    setCycleLoaded(true);
    setCycleError(false);
    return cycle;
  }, [fetchCycle]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetchCycle().then(
      (cycle) => {
        if (!alive) return;
        setActiveCycle(cycle);
        setCycleLoaded(true);
        setCycleError(false);
      },
      (error) => {
        if (!alive) return;
        setCycleLoaded(false);
        setCycleError(true);
        showError(error);
      },
    );
    return () => {
      alive = false;
      setCycleLoaded(false);
      setCycleError(false);
    };
  }, [fetchCycle, loadNonce, open, showError]);

  return useMemo(() => {
    if (!club || !database || isDemo) return null;
    const after = () => {
      void loadCycle().catch(() => undefined);
      void refreshClubState().catch(() => undefined);
    };
    const run = async <T,>(label: string, operation: () => Promise<T>) => {
      let data: T | null = null;
      const succeeded = await runOptimistic(label, () => undefined, () => undefined, async () => {
        data = await operation();
      });
      if (succeeded) after();
      return { succeeded, data: data as T | null };
    };
    return {
      isAdmin: club.role === "owner" || club.role === "admin",
      activeCycle,
      cycleLoaded,
      cycleError,
      retryCycle,
      async setClubGame(game, mode) {
        let current: Awaited<ReturnType<typeof loadCycle>>;
        try {
          current = await loadCycle();
        } catch (error) {
          showError(error);
          return { succeeded: false };
        }
        const { succeeded, data } = await run(
          mode === "next" ? "Iniciando novo ciclo…" : current ? "Trocando jogo do ciclo…" : "Criando ciclo…",
          () => setScopedClubGame(database, { clubId: club.id, gameId: game.id, mode }),
        );
        if (succeeded) {
          const month = (await loadCycle().catch(() => null))?.month;
          void apiFetch("/api/push/club-game", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clubId: club.id, gameId: game.id, month }),
          }).catch(() => undefined);
          if (mode === "next" && current?.month)
            void apiFetch("/api/push/rewards", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ clubId: club.id, clubMonth: current.month }),
            }).catch(() => undefined);
        }
        return { succeeded, undoEventId: data?.undoEventId };
      },
      async previewClubGameUndo(eventId) {
        try {
          return await previewCycleUndo(database, eventId);
        } catch (error) {
          showError(error);
          return null;
        }
      },
      async undoClubGameChange(eventId, forceDelete = false) {
        const { succeeded, data } = await run("Revertendo decisão do ciclo…", () => undoCycleChange(database, eventId, forceDelete));
        return { succeeded, ...data };
      },
      async redoClubGameChange(eventId) {
        const { succeeded, data } = await run("Refazendo decisão do ciclo…", () => redoCycleChange(database, eventId));
        return { succeeded, undoEventId: data?.undoEventId };
      },
    };
  }, [activeCycle, cycleError, cycleLoaded, club, isDemo, loadCycle, refreshClubState, retryCycle, runOptimistic, showError, database]);
}

export function clubGameDialogId(club?: Pick<Club, "slug"> | null) {
  return club ? `club-game-${club.slug}` : "club-game";
}

export function ClubGameAdminDialog({
  game,
  club,
  variant = "button",
  className,
}: {
  game: Game;
  club?: Club | null;
  variant?: "button" | "icon" | "none";
  className?: string;
}) {
  const app = useApp();
  const dialog = useUrlDialog(clubGameDialogId(club), { item: game.id });
  const target = useTargetClubOps(club, dialog.open);
  const {
    isAdmin,
    activeCycle,
    setClubGame,
    previewClubGameUndo,
    undoClubGameChange,
    redoClubGameChange,
  }: ClubGameOps = target || app;
  const cycleKnown = target ? target.cycleLoaded : true;
  const [submitting, setSubmitting] = useState(false);
  const [undoPreview, setUndoPreview] = useState<ClubUndoPreview | null>(null);

  if (!isAdmin) return null;

  const currentGameTitle = activeCycle?.game?.title;
  const isCurrentGame = activeCycle?.game_id === game.id;
  const phase = (dialog.getParam("modalTab") || "choose") as ClubGamePhase;
  const confirmMode = phase === "confirm-next" ? "next" : "current";
  const undoEventId = dialog.getParam("action");
  const previousUndoEventId = dialog.getParam("source");

  async function confirm(mode: "current" | "next") {
    setSubmitting(true);
    let result: Awaited<ReturnType<ClubGameOps["setClubGame"]>>;
    try {
      result = await setClubGame(game, mode);
    } catch (error) {
      app.showError(error);
      return;
    } finally {
      setSubmitting(false);
    }
    if (!result.succeeded) return;
    dialog.setParam("action", result.undoEventId || null);
    dialog.setParam("source", null);
    dialog.setParam("modalTab", "done");
  }

  async function beginUndo(eventId: string) {
    setSubmitting(true);
    let preview: ClubUndoPreview | null;
    try {
      preview = await previewClubGameUndo(eventId);
    } catch (error) {
      app.showError(error);
      return;
    } finally {
      setSubmitting(false);
    }
    if (!preview) return;
    setUndoPreview(preview);
    dialog.setParam("action", eventId);
    dialog.setParam("modalTab", "confirm-undo");
  }

  async function confirmUndo() {
    if (!undoEventId) return;
    setSubmitting(true);
    let result: Awaited<ReturnType<ClubGameOps["undoClubGameChange"]>>;
    try {
      result = await undoClubGameChange(undoEventId);
    } catch (error) {
      app.showError(error);
      return;
    } finally {
      setSubmitting(false);
    }
    if (!result.succeeded) return;
    setUndoPreview(null);
    dialog.setParam("action", result.redoEventId || null);
    dialog.setParam("source", result.previousUndoEventId || null);
    dialog.setParam("modalTab", "undone");
  }

  async function redo() {
    if (!undoEventId) return;
    setSubmitting(true);
    let result: Awaited<ReturnType<ClubGameOps["redoClubGameChange"]>>;
    try {
      result = await redoClubGameChange(undoEventId);
    } catch (error) {
      app.showError(error);
      return;
    } finally {
      setSubmitting(false);
    }
    if (!result.succeeded) return;
    dialog.setParam("action", result.undoEventId || null);
    dialog.setParam("source", null);
    dialog.setParam("modalTab", "done");
  }

  const dialogTitle = clubGameAdminLabels.titles[phase] ?? clubGameAdminLabels.titles["confirm-current"];

  return (
    <>
      {variant === "icon" ? (
        <IconButton
          label={`Definir ${game.title} como jogo do clube`}
          size="sm"
          variant="tinted"
          className={className}
          onClick={() => dialog.show()}
        >
          <Crown />
        </IconButton>
      ) : variant === "button" ? (
        <Button variant="gray" className={className} onClick={() => dialog.show()}>
          <Crown aria-hidden />
          Gerenciar jogo do clube
        </Button>
      ) : null}
      <Sheet
        open={dialog.open}
        onOpenChange={(open) => (open ? dialog.show() : dialog.close())}
        title={dialogTitle}
        description={clubGameDescription(phase, club?.name)}
      >
        <div className="space-y-4 pt-1">
          {!["confirm-undo", "undone"].includes(phase) && <GameDialogPreview game={game} />}

          {phase === "choose" && (
            target?.cycleError ? (
              <Notice
                tone="error"
                title="Não foi possível carregar o ciclo atual."
                action={
                  <Button variant="gray" size="sm" onClick={target.retryCycle}>
                    Tentar novamente
                  </Button>
                }
              >
                Tente novamente antes de alterar o jogo do clube.
              </Notice>
            ) : (
              <div className={cn("card divide-y divide-separator overflow-hidden", !cycleKnown && "invisible")}>
                <ChoiceButton
                  icon={RefreshCw}
                  disabled={isCurrentGame || !cycleKnown}
                  title={clubGameAdminLabels.currentChoiceTitle(Boolean(activeCycle))}
                  description={clubGameAdminLabels.currentChoiceDescription(game.title, isCurrentGame, currentGameTitle, Boolean(activeCycle))}
                  onClick={() => dialog.setParam("modalTab", "confirm-current")}
                />
                <ChoiceButton
                  icon={CalendarPlus2}
                  disabled={!cycleKnown}
                  title={clubGameAdminLabels.nextChoiceTitle(game.title, Boolean(activeCycle))}
                  description={clubGameAdminLabels.nextChoiceDescription(Boolean(activeCycle))}
                  onClick={() => dialog.setParam("modalTab", "confirm-next")}
                />
              </div>
            )
          )}

          {(phase === "confirm-current" || phase === "confirm-next") && (
            <>
              <p className="px-1 text-body text-label-2">
                {clubGameConfirmParts(confirmMode, game.title, currentGameTitle, Boolean(activeCycle)).map((part, index) =>
                  part.strong ? (
                    <strong key={index} className="font-semibold text-label">
                      {part.text}
                    </strong>
                  ) : (
                    part.text
                  ),
                )}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="gray" onClick={() => dialog.setParam("modalTab", null)}>
                  {clubGameAdminLabels.back}
                </Button>
                <Button loading={submitting} onClick={() => void confirm(confirmMode)}>
                  {clubGameAdminLabels.confirm}
                </Button>
              </div>
            </>
          )}

          {phase === "done" && (
            <>
              <Notice tone="success" title={clubGameAdminLabels.doneTitle}>
                {clubGameAdminLabels.doneMessage}
              </Notice>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="gray"
                  disabled={!undoEventId}
                  loading={submitting}
                  onClick={() => undoEventId && void beginUndo(undoEventId)}
                >
                  <Undo2 aria-hidden />
                  {clubGameAdminLabels.undo}
                </Button>
                <Button onClick={() => dialog.close()}>{clubGameAdminLabels.finish}</Button>
              </div>
            </>
          )}

          {phase === "confirm-undo" && undoPreview && (
            <UndoConfirmation
              preview={undoPreview}
              submitting={submitting}
              onBack={() => dialog.setParam("modalTab", "done")}
              onConfirm={() => void confirmUndo()}
            />
          )}

          {phase === "undone" && (
            <>
              <Notice tone="info" title={clubGameAdminLabels.undoneTitle}>
                {clubGameAdminLabels.undoneMessage}
              </Notice>
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="gray" disabled={!undoEventId || submitting} onClick={() => void redo()}>
                    <RotateCcw aria-hidden />
                    {clubGameAdminLabels.redo}
                  </Button>
                  {previousUndoEventId ? (
                    <Button
                      variant="gray"
                      disabled={submitting}
                      onClick={() => void beginUndo(previousUndoEventId)}
                    >
                      <Undo2 aria-hidden />
                      {clubGameAdminLabels.keepGoingBack}
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
                <Button block onClick={() => dialog.close()}>
                  {clubGameAdminLabels.finish}
                </Button>
              </div>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}

function ChoiceButton({
  icon: Icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: typeof RefreshCw;
  title: string;
  description: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-3 whitespace-normal px-4 py-3 text-left transition-colors hover:bg-fill-4 active:bg-fill-3 disabled:pointer-events-none disabled:opacity-70"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-accent-text" />
      <span className="min-w-0 flex-1">
        <strong className="block text-body font-semibold text-label">{title}</strong>
        <span className="mt-0.5 block text-footnote text-label-2">{description}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-label-4" />
    </button>
  );
}

function UndoConfirmation({
  preview,
  submitting,
  onBack,
  onConfirm,
}: {
  preview: ClubUndoPreview;
  submitting: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const removesCycle = preview.action === "created";
  return (
    <>
      <Notice
        tone="warning"
        title={removesCycle ? clubGameAdminLabels.removesCycleTitle : clubGameAdminLabels.restoresGameTitle}
      >
        {removesCycle ? clubGameAdminLabels.removesCycleMessage : clubGameAdminLabels.restoresGameMessage}
      </Notice>
      {preview.blocked && (
        <Notice tone="error" title={clubGameAdminLabels.blockedTitle}>
          {clubGameAdminLabels.blockedMessage(preview)}
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="gray" onClick={onBack}>
          {clubGameAdminLabels.back}
        </Button>
        <Button
          variant="destructive"
          className="tone-negative tone-text"
          loading={submitting}
          disabled={preview.blocked}
          onClick={onConfirm}
        >
          {clubGameAdminLabels.undoDecision}
        </Button>
      </div>
    </>
  );
}
