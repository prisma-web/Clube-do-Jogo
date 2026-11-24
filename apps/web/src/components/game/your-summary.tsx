"use client";

import { CalendarCheck, NotebookText } from "lucide-react";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LikedMark, Stars } from "@/components/diary/stars";
import { ListRow, ListSection } from "@/components/ui/list";
import { formatShortDay, type DiaryEntry, type DiaryGame, type GameDiary } from "@/lib/diary";

/** The address of a game's personal notes page. */
export function notesHref(gameId: string) {
  return `/jogos/${encodeURIComponent(gameId)}/anotacoes`;
}

/**
 * The personal summary on the game page, one inset grouped card right under the actions: the status (a
 * pop-up row: "Status ··· Pausado ⇅", or "Definir" before there is one), the latest session ("12 de nov.",
 * "Último registro", with its stars and ♥; opens the log) and "Anotações · N", which leads to the notes page (and is
 * how the first note gets written, so it is always there). Each row has its icon in the same column.
 */
export function YourSummary({
  game,
  diary,
  notes,
  onOpenLog,
  className,
}: {
  game: DiaryGame;
  diary: GameDiary;
  /** Notes count; undefined while it loads. */
  notes: number | undefined;
  onOpenLog: (entry: DiaryEntry) => void;
  className?: string;
}) {
  const latest = diary.logs[0];
  const sessions = diary.logs.length;
  return (
    <ListSection className={className}>
      <li>
        <GameStatusMenu game={game} row />
      </li>
      {latest && (
        <ListRow
          onClick={() => onOpenLog({ ...latest, game })}
          chevron
          leading={<CalendarCheck aria-hidden className="size-5" />}
          // The date leads and the label goes under it: "Jogou em 12 de nov." did not fit the desktop column.
          title={formatShortDay(latest.played_on)}
          subtitle={sessions > 1 ? `Último de ${sessions} registros` : "Último registro"}
          trailing={
            (latest.rating || latest.liked) && (
              <span className="inline-flex items-center gap-1.5">
                <Stars rating={latest.rating} size="sm" compact />
                {latest.liked && <LikedMark />}
              </span>
            )
          }
        />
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
