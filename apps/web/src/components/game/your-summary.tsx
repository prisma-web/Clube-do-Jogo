"use client";

import { NotebookText } from "lucide-react";
import { GAME_STATUS_LABELS } from "@clube-do-jogo/domain";
import { statusIcons } from "@/components/diary/game-status-menu";
import { LikedMark, Stars } from "@/components/diary/stars";
import { ListRow, ListSection } from "@/components/ui/list";
import { formatShortDay, type DiaryEntry, type DiaryGame, type GameDiary } from "@/lib/diary";

/** The address of a game's personal notes page. */
export function notesHref(gameId: string) {
  return `/jogos/${encodeURIComponent(gameId)}/anotacoes`;
}

/**
 * The personal summary on the game page, a card without a heading right under the actions: the
 * latest session ("Jogou em 12 de nov." with its stars and ♥, opens the log), the status, and
 * "Anotações · N", which leads to the notes page (and is how the first note gets written, so it is
 * always there).
 */
export function YourSummary({
  game,
  diary,
  notes,
  onOpenLog,
  onLog,
  className,
}: {
  game: DiaryGame;
  diary: GameDiary;
  /** Notes count; undefined while it loads. */
  notes: number | undefined;
  onOpenLog: (entry: DiaryEntry) => void;
  onLog: () => void;
  className?: string;
}) {
  const latest = diary.logs[0];
  const status = diary.status;
  const StatusIcon = status ? statusIcons[status] : null;
  const statusLine = status ? GAME_STATUS_LABELS[status] : null;
  const sessions = diary.logs.length;
  return (
    <ListSection className={className}>
      {latest ? (
        <ListRow
          onClick={() => onOpenLog({ ...latest, game })}
          chevron
          title={`Jogou em ${formatShortDay(latest.played_on)}`}
          subtitle={[statusLine, sessions > 1 ? `${sessions} registros` : null].filter(Boolean).join(" · ") || "1 registro"}
          trailing={
            <span className="inline-flex items-center gap-1.5">
              <Stars rating={latest.rating} size="sm" compact />
              {latest.liked && <LikedMark />}
            </span>
          }
        />
      ) : (
        status &&
        StatusIcon && (
          <ListRow
            onClick={onLog}
            chevron
            leading={<StatusIcon aria-hidden className="size-5" />}
            title={statusLine}
            subtitle="Nenhum registro ainda"
          />
        )
      )}
      <ListRow
        href={notesHref(game.id)}
        leading={<NotebookText aria-hidden className="size-5" />}
        title="Anotações"
        // Only the count: a word here squeezed the title to "Anot…" in the desktop side column.
        trailing={notes ? <span className="tabular">{notes}</span> : undefined}
      />
    </ListSection>
  );
}
