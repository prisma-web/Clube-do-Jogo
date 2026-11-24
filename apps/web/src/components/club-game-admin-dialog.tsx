"use client";

import { useState } from "react";
import { CalendarPlus2, ChevronRight, Crown, RefreshCw, RotateCcw, Undo2 } from "lucide-react";
import type { Game } from "@/lib/types";
import { useUrlDialog } from "@/hooks/use-url-state";
import { type ClubUndoPreview, useApp } from "./app-provider";
import { GameDialogPreview } from "./game-dialog-preview";
import { Button, IconButton } from "./ui/button";
import { Notice } from "./ui/form";
import { Sheet } from "./ui/sheet";
import { cn } from "@/lib/utils";

export function ClubGameAdminDialog({
  game,
  variant = "button",
  className,
}: {
  game: Game;
  /** `none`: sem gatilho próprio (abra com `useUrlDialog("club-game", { item: game.id }).show()`). */
  variant?: "button" | "icon" | "none";
  className?: string;
}) {
  const {
    isAdmin,
    activeCycle,
    setClubGame,
    previewClubGameUndo,
    undoClubGameChange,
    redoClubGameChange,
  } = useApp();
  const dialog = useUrlDialog("club-game", { item: game.id });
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
          className={cn("club-admin-trigger", className)}
          onClick={() => dialog.show()}
        >
          <Crown />
        </IconButton>
      ) : variant === "button" ? (
        <Button variant="tinted" className={cn("club-admin-trigger", className)} onClick={() => dialog.show()}>
          <Crown aria-hidden />
          Gerenciar jogo do clube
        </Button>
      ) : null}
      <Sheet
        open={dialog.open}
        onOpenChange={(open) => (open ? dialog.show() : dialog.close())}
        title={dialogTitle}
        description={
          phase === "choose"
            ? "Escolha o que deve acontecer com o ciclo."
            : phase === "confirm-undo"
              ? "Revise o que será removido antes de continuar."
              : "A alteração fica no histórico administrativo."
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
