"use client";

import { useState } from "react";
import { Check, CircleSlash, Copy, Hourglass, MonitorX, RotateCcw, Tag, TextCursorInput } from "lucide-react";
import {
  VOTE_REASON_TEXT_MAX,
  voteReasonAnswer,
  voteReasonLabel as sharedVoteReasonLabel,
  voteReasonLabels,
  voteReasonNeedsText,
  voteReasonOrder,
} from "@clube-do-jogo/domain";
import type { VoteReason } from "@/lib/types";
import { Button } from "./ui/button";
import { TextArea } from "./ui/form";
import { ListRow, ListSection } from "./ui/list";
import { Sheet } from "./ui/sheet";

const voteReasonIcons: Record<VoteReason, typeof RotateCcw> = {
  played_before: RotateCcw,
  played_similar: Copy,
  too_long: Hourglass,
  not_interested: CircleSlash,
  cannot_run: MonitorX,
  too_expensive: Tag,
  other: TextCursorInput,
};

export const voteReasons = voteReasonOrder.map((value) => ({ value, label: voteReasonLabels[value], Icon: voteReasonIcons[value] }));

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
  const answer = reason && voteReasonNeedsText(reason) ? voteReasonAnswer(reason, text) : null;

  function pick(value: VoteReason) {
    setReason(value);
    if (!voteReasonNeedsText(value)) onConfirm(value, null);
  }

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
            onClick={() => pick(option.value)}
          />
        ))}
      </ListSection>
      {reason && voteReasonNeedsText(reason) && (
        <>
          <TextArea
            label="Conte o motivo"
            autoFocus
            maxLength={VOTE_REASON_TEXT_MAX}
            rows={3}
            className="min-h-20 resize-none"
            value={text}
            onChange={(event) => setText(event.target.value)}
            hint={`${text.length}/${VOTE_REASON_TEXT_MAX}`}
          />
          <Button
            block
            size="lg"
            variant="destructive"
            className="tone-negative tone-text"
            disabled={!answer}
            onClick={() => answer && onConfirm(answer.reason, answer.text)}
          >
            Enviar
          </Button>
        </>
      )}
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
