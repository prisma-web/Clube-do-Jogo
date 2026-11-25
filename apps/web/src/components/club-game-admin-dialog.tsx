"use client";

import { untypedClient } from "@clube-do-jogo/data";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus2, ChevronRight, Crown, RefreshCw, RotateCcw, Undo2 } from "lucide-react";
import type { Game } from "@/lib/types";
import { useUrlDialog } from "@/hooks/use-url-state";
import { apiFetch } from "@/lib/api-client";
import { createClient } from "@/lib/supabase/client";
import { type ClubUndoPreview, useApp } from "./app-provider";
import type { Club } from "./club-context";
import { GameDialogPreview } from "./game-dialog-preview";
import { Button, IconButton } from "./ui/button";
import { Notice } from "./ui/form";
import { Sheet } from "./ui/sheet";

type ClubGameOps = Pick<
  ReturnType<typeof useApp>,
  "isAdmin" | "setClubGame" | "previewClubGameUndo" | "undoClubGameChange" | "redoClubGameChange"
> & { activeCycle: { game_id: string | null; game?: { title?: string | null } | null } | null };

const resultError = (result: unknown) =>
  result && typeof result === "object" && "error" in result ? (result as { error?: unknown }).error || null : null;

/**
 * The same operations as the active club's (`useApp`), for any club the person administers: the
 * game page is club-agnostic, so the admin picks the club. Reads that club's active cycle when the
 * dialog opens; after a change, the app's active club state is refreshed too (it may be the same).
 */
function useTargetClubOps(club: Club | null | undefined, open: boolean): ClubGameOps | null {
  const { runOptimistic, showError, refreshClubState, isDemo } = useApp();
  const supabase = useMemo(() => (club ? createClient(club.id) : null), [club]);
  const [activeCycle, setActiveCycle] = useState<ClubGameOps["activeCycle"]>(null);
  const fetchCycle = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase
      .from("club_cycles")
      .select("month, game_id, game:games(title)")
      .eq("status", "active")
      .maybeSingle();
    return (data as { month: string; game_id: string | null; game: { title: string | null } | null } | null) || null;
  }, [supabase]);
  const loadCycle = useCallback(async () => {
    const cycle = await fetchCycle();
    setActiveCycle(cycle);
    return cycle;
  }, [fetchCycle]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetchCycle().then((cycle) => alive && setActiveCycle(cycle));
    return () => {
      alive = false;
    };
  }, [fetchCycle, open]);

  return useMemo(() => {
    if (!club || !supabase || isDemo) return null;
    const after = () => {
      void loadCycle();
      void refreshClubState().catch(() => undefined);
    };
    const run = async <T,>(label: string, rpc: string, args: Record<string, unknown>) => {
      let data: T | null = null;
      const succeeded = await runOptimistic(label, () => undefined, () => undefined, async () => {
        const result = await untypedClient(supabase).rpc(rpc, args);
        data = result.data as T | null;
        return result;
      });
      if (succeeded) after();
      return { succeeded, data: data as T | null };
    };
    return {
      isAdmin: club.role === "owner" || club.role === "admin",
      activeCycle,
      async setClubGame(game, mode) {
        const current = await loadCycle();
        const { succeeded, data } = await run<{ undo_event_id?: string }>(
          mode === "next" ? "Iniciando novo ciclo…" : current ? "Trocando jogo do ciclo…" : "Criando ciclo…",
          "set_scoped_club_game",
          { target_club: club.id, selected_game_id: game.id, mode },
        );
        if (succeeded) {
          const month = (await loadCycle())?.month;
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
        return { succeeded, undoEventId: data?.undo_event_id };
      },
      async previewClubGameUndo(eventId) {
        const result = await supabase.rpc("scoped_cycle_undo_preview", { change_event_id: eventId });
        const error = resultError(result);
        if (error) {
          showError(error);
          return null;
        }
        return result.data as ClubUndoPreview | null;
      },
      async undoClubGameChange(eventId, forceDelete = false) {
        const { succeeded, data } = await run<{ redo_event_id?: string; previous_undo_event_id?: string; redo_expires_at?: string }>(
          "Revertendo decisão do ciclo…",
          "scoped_cycle_undo",
          { change_event_id: eventId, force_delete: forceDelete },
        );
        return {
          succeeded,
          redoEventId: data?.redo_event_id,
          previousUndoEventId: data?.previous_undo_event_id,
          redoExpiresAt: data?.redo_expires_at,
        };
      },
      async redoClubGameChange(eventId) {
        const { succeeded, data } = await run<{ undo_event_id?: string }>("Refazendo decisão do ciclo…", "scoped_cycle_redo", {
          change_event_id: eventId,
        });
        return { succeeded, undoEventId: data?.undo_event_id };
      },
    };
  }, [activeCycle, club, isDemo, loadCycle, refreshClubState, runOptimistic, showError, supabase]);
}

/** The URL dialog id of the admin dialog: one per club when the dialog targets a given club. */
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
  /**
   * The club to change. Without it, the active club (`useApp`). The game page passes it: it is not
   * tied to a club, so the admin picks one of the clubs they administer.
   */
  club?: Club | null;
  /** `none`: sem gatilho próprio (abra com `useUrlDialog(clubGameDialogId(club), { item: game.id }).show()`). */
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
  const [submitting, setSubmitting] = useState(false);
  const [undoPreview, setUndoPreview] = useState<ClubUndoPreview | null>(null);

  if (!isAdmin) return null;

  const currentGameTitle = activeCycle?.game?.title;
  const isCurrentGame = activeCycle?.game_id === game.id;
  const phase = dialog.getParam("modalTab") || "choose";
  const confirmMode = phase === "confirm-next" ? "next" : "current";
  const undoEventId = dialog.getParam("action");
  const previousUndoEventId = dialog.getParam("source");

  async function confirm(mode: "current" | "next") {
    setSubmitting(true);
    const result = await setClubGame(game, mode);
    setSubmitting(false);
    if (!result.succeeded) return;
    dialog.setParam("action", result.undoEventId || null);
    dialog.setParam("source", null);
    dialog.setParam("modalTab", "done");
  }

  async function beginUndo(eventId: string) {
    setSubmitting(true);
    const preview = await previewClubGameUndo(eventId);
    setSubmitting(false);
    if (!preview) return;
    setUndoPreview(preview);
    dialog.setParam("action", eventId);
    dialog.setParam("modalTab", "confirm-undo");
  }

  async function confirmUndo() {
    if (!undoEventId) return;
    setSubmitting(true);
    const result = await undoClubGameChange(undoEventId);
    setSubmitting(false);
    if (!result.succeeded) return;
    setUndoPreview(null);
    dialog.setParam("action", result.redoEventId || null);
    dialog.setParam("source", result.previousUndoEventId || null);
    dialog.setParam("modalTab", "undone");
  }

  async function redo() {
    if (!undoEventId) return;
    setSubmitting(true);
    const result = await redoClubGameChange(undoEventId);
    setSubmitting(false);
    if (!result.succeeded) return;
    dialog.setParam("action", result.undoEventId || null);
    dialog.setParam("source", null);
    dialog.setParam("modalTab", "done");
  }

  const dialogTitle =
    phase === "choose"
      ? "Definir jogo do clube"
      : phase === "done"
        ? "Decisão aplicada"
        : phase === "undone"
          ? "Decisão desfeita"
          : phase === "confirm-undo"
            ? "Desfazer esta decisão?"
            : "Confirmar decisão";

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
        description={
          (club ? `${club.name} · ` : "") +
          (phase === "choose"
            ? "Escolha o que deve acontecer com o ciclo."
            : phase === "confirm-undo"
              ? "Revise o que será removido antes de continuar."
              : "A alteração fica no histórico administrativo.")
        }
      >
        <div className="space-y-4 pt-1">
          {!["confirm-undo", "undone"].includes(phase) && <GameDialogPreview game={game} />}

          {phase === "choose" && (
            <div className="card divide-y divide-separator overflow-hidden">
              <ChoiceButton
                icon={RefreshCw}
                disabled={isCurrentGame}
                title={activeCycle ? "Trocar jogo do ciclo atual" : "Definir jogo do ciclo"}
                description={
                  isCurrentGame
                    ? "Este já é o jogo do ciclo ativo."
                    : activeCycle
                      ? `${game.title} substituirá ${currentGameTitle || "o jogo atual"}. Se já houver comentários, inicie um novo ciclo.`
                      : `${game.title} será o jogo deste ciclo.`
                }
                onClick={() => dialog.setParam("modalTab", "confirm-current")}
              />
              <ChoiceButton
                icon={CalendarPlus2}
                title={activeCycle ? `Encerrar ciclo e iniciar ${game.title}` : "Iniciar ciclo com este jogo"}
                description={
                  activeCycle ? "Encerra o ciclo atual e inicia o próximo agora." : "Inicia o ciclo agora."
                }
                onClick={() => dialog.setParam("modalTab", "confirm-next")}
              />
            </div>
          )}

          {(phase === "confirm-current" || phase === "confirm-next") && (
            <>
              <p className="px-1 text-body text-label-2">
                {confirmMode === "next" ? (
                  <>
                    {activeCycle && <>O ciclo atual será encerrado. </>}O próximo ciclo começa agora com{" "}
                    <strong className="font-semibold text-label">{game.title}</strong>.
                  </>
                ) : (
                  <>
                    O jogo do ciclo será <strong className="font-semibold text-label">{game.title}</strong>.
                    {currentGameTitle && currentGameTitle !== game.title ? (
                      <>
                        {" "}
                        <strong className="font-semibold text-label">{currentGameTitle}</strong> será substituído.
                      </>
                    ) : null}{" "}
                    Uma troca só é permitida enquanto o ciclo não tem comentários.
                  </>
                )}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="gray" onClick={() => dialog.setParam("modalTab", null)}>
                  Voltar
                </Button>
                <Button loading={submitting} onClick={() => void confirm(confirmMode)}>
                  Confirmar
                </Button>
              </div>
            </>
          )}

          {phase === "done" && (
            <>
              <Notice tone="success" title="Decisão registrada">
                Você pode desfazê-la e, se necessário, continuar voltando pelos ciclos anteriores.
              </Notice>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="gray"
                  disabled={!undoEventId}
                  loading={submitting}
                  onClick={() => undoEventId && void beginUndo(undoEventId)}
                >
                  <Undo2 aria-hidden />
                  Desfazer
                </Button>
                <Button onClick={() => dialog.close()}>Concluir</Button>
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
              <Notice tone="info" title="Decisão desfeita">
                Você tem 5 minutos para refazê-la. Uma nova definição manual cancela essa possibilidade.
              </Notice>
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="gray" disabled={!undoEventId || submitting} onClick={() => void redo()}>
                    <RotateCcw aria-hidden />
                    Refazer
                  </Button>
                  {previousUndoEventId ? (
                    <Button
                      variant="gray"
                      disabled={submitting}
                      onClick={() => void beginUndo(previousUndoEventId)}
                    >
                      <Undo2 aria-hidden />
                      Continuar voltando
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
                <Button block onClick={() => dialog.close()}>
                  Concluir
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
      className="flex w-full items-center gap-3 whitespace-normal px-4 py-3 text-left transition-colors hover:bg-fill-4 active:bg-fill-3 disabled:pointer-events-none disabled:opacity-50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
        <Icon aria-hidden className="size-5" />
      </span>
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
        title={removesCycle ? "O ciclo recém-criado será removido" : "O jogo anterior será restaurado"}
      >
        {removesCycle
          ? "O ciclo anterior será reaberto e seus retratos históricos e recompensas de encerramento serão recalculados no próximo fechamento. Seu backlog e suas anotações pessoais permanecem."
          : "Esta troca mantém votos, progresso e anotações pessoais."}
      </Notice>
      {preview.blocked && (
        <Notice tone="error" title="Não é possível desfazer">
          Já existem contribuições neste ciclo ({preview.comments} comentários, {preview.reactions} reações,{" "}
          {preview.votes} votos). Elas não serão apagadas por esta ação.
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="gray" onClick={onBack}>
          Voltar
        </Button>
        <Button
          variant="destructive"
          className="tone-negative tone-text"
          loading={submitting}
          disabled={preview.blocked}
          onClick={onConfirm}
        >
          Desfazer decisão
        </Button>
      </div>
    </>
  );
}
