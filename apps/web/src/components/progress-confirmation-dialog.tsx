"use client";

import type { Game, ProgressStatus } from "@/lib/types";
import { Confirm } from "./ui/confirm";

const labels = {
  not_started: "Não iniciado",
  started: "Comecei",
  finished: "Finalizado",
} as const;

/** Confirma uma mudança de progresso que apaga ou preserva datas (alerta HIG). */
export function ProgressConfirmationDialog({
  open,
  onOpenChange,
  game,
  currentStatus,
  targetStatus,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: Game | null;
  currentStatus: ProgressStatus;
  targetStatus: ProgressStatus;
  onConfirm: () => void;
}) {
  if (!game) return null;
  const destructive = targetStatus === "not_started";
  const message = destructive
    ? "A data de início, a data de fim e sua avaliação serão apagadas."
    : currentStatus === "finished" && targetStatus === "started"
      ? "A data de início será preservada. A data de finalização será removida."
      : targetStatus === "finished"
        ? "A data de início existente será preservada."
        : "A data de início será registrada apenas se ainda não existir.";
  return (
    <Confirm
      open={open}
      onOpenChange={onOpenChange}
      title={`Marcar ${game.title} como “${labels[targetStatus]}”?`}
      message={message}
      confirmLabel="Confirmar"
      destructive={destructive}
      onConfirm={onConfirm}
    />
  );
}
