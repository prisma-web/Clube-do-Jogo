"use client";

import { GAME_STATUS_LABELS, registroDateLabel, todayISO, type GameLog } from "@clube-do-jogo/domain";
import { Stars } from "@/components/diary/stars";
import { ListRow } from "@/components/ui/list";

export function RegistroRow({ registro, onOpen }: { registro: GameLog; onOpen: () => void }) {
  const details = [registro.status_after && GAME_STATUS_LABELS[registro.status_after], registro.platform].filter(Boolean).join(" · ");
  return (
    <ListRow
      onClick={onOpen}
      chevron
      title={registroDateLabel(registro, todayISO())}
      subtitle={registro.review ? `“${registro.review}”` : details || undefined}
      trailing={<Stars rating={registro.rating} size="sm" />}
    />
  );
}
