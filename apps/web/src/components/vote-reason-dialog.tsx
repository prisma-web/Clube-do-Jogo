"use client";

import { useState } from "react";
import { Check, Copy, Hourglass, MonitorX, RotateCcw, Tag, TextCursorInput } from "lucide-react";
import { voteReasonLabel as sharedVoteReasonLabel, voteReasonLabels } from "@clube-do-jogo/domain";
import type { VoteReason } from "@/lib/types";
import { Button } from "./ui/button";
import { TextArea } from "./ui/form";
import { ListRow, ListSection } from "./ui/list";
import { Sheet } from "./ui/sheet";

export const voteReasons = [
  { value: "played_before", label: voteReasonLabels.played_before, Icon: RotateCcw },
  { value: "played_similar", label: voteReasonLabels.played_similar, Icon: Copy },
  { value: "too_long", label: voteReasonLabels.too_long, Icon: Hourglass },
  { value: "cannot_run", label: voteReasonLabels.cannot_run, Icon: MonitorX },
  { value: "too_expensive", label: voteReasonLabels.too_expensive, Icon: Tag },
  { value: "other", label: voteReasonLabels.other, Icon: TextCursorInput },
] as const;

export function voteReasonLabel(reason?: VoteReason | null) {
  return sharedVoteReasonLabel(reason);
}

function ReasonForm({
  initialReason,
  initialText,
  onConfirm,
}: {
  initialReason?: VoteReason | null;
  initialText?: string | null;
  onConfirm: (reason: VoteReason, text: string | null) => void;
}) {
  const [reason, setReason] = useState<VoteReason | null>(initialReason || null);
  const [text, setText] = useState(initialText || "");
  const valid = Boolean(reason) && (reason !== "other" || Boolean(text.trim()));
  return (
    <div className="space-y-4 pt-1">
      <ListSection footer="O clube vê o motivo ao abrir as escolhas do jogo.">
        {voteReasons.map((option) => (
          <ListRow
            key={option.value}
            leading={<option.Icon className="size-5" />}
            title={option.label}
            selected={reason === option.value}
            trailing={reason === option.value ? <Check aria-hidden className="size-5 text-accent-text" /> : undefined}
            onClick={() => setReason(option.value)}
          />
        ))}
      </ListSection>
      {reason === "other" && (
        <TextArea
          label="Conte o motivo"
          autoFocus
          maxLength={150}
          rows={3}
          className="min-h-20 resize-none"
          value={text}
          onChange={(event) => setText(event.target.value)}
          hint={`${text.length}/150`}
        />
      )}
      <Button
        block
        size="lg"
        variant="destructive"
        className="tone-negative tone-text"
        disabled={!valid}
        onClick={() => reason && onConfirm(reason, reason === "other" ? text.trim() : null)}
      >
        Confirmar Não
      </Button>
    </div>
  );
}

export function VoteReasonDialog({
  open,
  initialReason,
  initialText,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  initialReason?: VoteReason | null;
  initialText?: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: VoteReason, text: string | null) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Por que você não jogaria?">
      {open && (
        <ReasonForm
          key={`${initialReason || "new"}:${initialText || ""}`}
          initialReason={initialReason}
          initialText={initialText}
          onConfirm={onConfirm}
        />
      )}
    </Sheet>
  );
}
