"use client";

import { CalendarCheck, NotebookText } from "lucide-react";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LikedMark, Stars } from "@/components/diary/stars";
import { ListRow, ListSection } from "@/components/ui/list";
import { formatShortDay, type DiaryEntry, type DiaryGame, type GameDiary } from "@/lib/diary";

export function notesHref(gameId: string) {
  return `/jogos/${encodeURIComponent(gameId)}/anotacoes`;
}

export function YourSummary({
  game,
  diary,
  notes,
  onOpenLog,
  className,
}: {
  game: DiaryGame;
  diary: GameDiary;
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
        trailing={notes ? <span className="tabular">{notes}</span> : undefined}
      />
    </ListSection>
  );
}
