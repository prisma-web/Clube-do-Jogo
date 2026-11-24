"use client";

import { MessageCircle } from "lucide-react";
import type { Game } from "@/lib/types";
import { useApp } from "./app-provider";
import { Conversation } from "./conversation/conversation";
import { EmptyState } from "./ui/empty-state";

/**
 * The conversation of the cycle on screen (the month chosen in the cycle selector), shown under the game of
 * the cycle. It is the shared `Conversation` on the `cycle` thread: a closed cycle is read-only.
 */
export function Timeline({ game }: { game: Game }) {
  const { cycles, selectedMonth, isHistorical, isDemo } = useApp();
  const cycle = cycles.find((item) => item.month === selectedMonth);
  const threadId = cycle?.id || (isDemo ? `demo-${selectedMonth}` : null);
  if (!threadId)
    return (
      <EmptyState
        compact
        icon={<MessageCircle />}
        title="Conversa indisponível"
        message="Este ciclo ainda não tem uma conversa."
      />
    );
  return (
    <Conversation
      key={threadId}
      kind="cycle"
      threadId={threadId}
      readOnly={isHistorical}
      readOnlyNote="Ciclo encerrado: a conversa fica só para leitura."
      emptyMessage={`Comece a conversa sobre ${game.title}.`}
      placeholder={`Mensagem sobre ${game.title}`}
    />
  );
}
