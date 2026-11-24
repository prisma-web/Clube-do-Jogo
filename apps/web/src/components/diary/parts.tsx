"use client";

import { useState } from "react";
import { EyeOff, Globe, Lock, MessageSquareText, RotateCcw, UsersRound } from "lucide-react";
import { DIARY_VISIBILITY_LABELS, GAME_STATUS_LABELS, type DiaryVisibility, type GameLog } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Poster } from "@/components/ui/poster";
import { Segmented } from "@/components/ui/segmented";
import { dayParts, formatDay, type DiaryEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { LikedMark, Stars } from "./stars";

const visibilityIcons = { public: Globe, followers: UsersRound, private: Lock } as const;

const visibilityHints: Record<DiaryVisibility, string> = {
  public: "Qualquer pessoa com conta pode ver.",
  followers: "Só quem segue você pode ver.",
  private: "Só você vê.",
};

/** Icon and label of a visibility (the label is always there: color and icon are never the only sign). */
export function VisibilityTag({ visibility, className }: { visibility: DiaryVisibility; className?: string }) {
  const Icon = visibilityIcons[visibility];
  return (
    <span className={cn("inline-flex items-center gap-1 text-footnote text-label-2", className)}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {DIARY_VISIBILITY_LABELS[visibility]}
    </span>
  );
}

/** Pública · Seguidores · Privada, with a line saying who sees it. */
export function VisibilityField({
  value,
  onChange,
  label = "Quem pode ver",
}: {
  value: DiaryVisibility;
  onChange: (value: DiaryVisibility) => void;
  label?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 px-1 text-footnote font-medium text-label-2">{label}</p>
      <Segmented
        label={label}
        value={value}
        onChange={onChange}
        className="flex"
        options={(Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[]).map((option) => ({
          value: option,
          label: DIARY_VISIBILITY_LABELS[option],
        }))}
      />
      <p className="mt-1.5 px-1 text-footnote text-label-3">{visibilityHints[value]}</p>
    </div>
  );
}

/**
 * A review. One marked as spoiler stays behind "Mostrar resenha" until the reader asks
 * (never for its author: pass `masked={false}`).
 */
export function ReviewText({ text, masked, clamp, className }: { text: string; masked: boolean; clamp?: boolean; className?: string }) {
  const [revealed, setRevealed] = useState(false);
  if (masked && !revealed)
    return (
      <div className={cn("flex min-h-11 items-center justify-between gap-3 rounded-control bg-fill-4 pl-3 pr-1", className)}>
        <span className="inline-flex min-w-0 items-center gap-2 text-subhead text-label-2">
          <EyeOff aria-hidden className="size-4 shrink-0" />
          <span className="truncate">Esta resenha contém spoilers</span>
        </span>
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="hit h-9 shrink-0 rounded-full px-3 text-subhead font-medium text-accent-text transition-colors hover:bg-fill-4"
        >
          Mostrar
        </button>
      </div>
    );
  return (
    <p className={cn("whitespace-pre-line text-callout text-label [overflow-wrap:anywhere]", clamp && "line-clamp-4", className)}>
      {text}
    </p>
  );
}

/** Stars, ♥, replay and review marks of a log, in one line. */
export function LogMarks({ log, className }: { log: Pick<GameLog, "rating" | "liked" | "replay" | "review">; className?: string }) {
  if (!log.rating && !log.liked && !log.replay && !log.review) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-label-2", className)}>
      <Stars rating={log.rating} size="sm" compact />
      {log.liked && <LikedMark />}
      {log.replay && (
        <span role="img" aria-label="Rejogando" className="inline-flex">
          <RotateCcw aria-hidden className="size-3.5" />
        </span>
      )}
      {log.review && (
        <span role="img" aria-label="Tem resenha" className="inline-flex">
          <MessageSquareText aria-hidden className="size-3.5" />
        </span>
      )}
    </span>
  );
}

/**
 * One line of a diary: day number, cover, title and the log's marks. With `onOpen` the whole line is a
 * button (your own diary: opens the log); with `href` it is a link (someone else's: the game page).
 */
export function DiaryRow({
  entry,
  onOpen,
  href,
  showDay = true,
}: {
  entry: DiaryEntry;
  onOpen?: () => void;
  href?: string;
  showDay?: boolean;
}) {
  const { day, weekday } = dayParts(entry.played_on);
  const body = (
    <>
      {showDay && (
        <span className="flex w-9 shrink-0 flex-col items-center" aria-label={formatDay(entry.played_on)}>
          <span aria-hidden className="tabular text-title2 font-semibold leading-6 text-label">
            {day}
          </span>
          <span aria-hidden className="text-caption2 uppercase text-label-3">
            {weekday}
          </span>
        </span>
      )}
      <Poster src={entry.game.image_url} title={entry.game.title} thumb className="w-11" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-body text-label">{entry.game.title}</span>
          {entry.game.release_year ? <span className="tabular shrink-0 text-footnote text-label-3">{entry.game.release_year}</span> : null}
        </span>
        <span className="mt-0.5 flex h-[1.125rem] min-w-0 items-center gap-2">
          <LogMarks log={entry} />
          {entry.status_after && <span className="truncate text-footnote text-label-2">{GAME_STATUS_LABELS[entry.status_after]}</span>}
        </span>
      </span>
    </>
  );
  const className = "flex min-h-[4.25rem] w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3";
  return (
    <li>
      {onOpen ? (
        <button type="button" onClick={onOpen} className={className}>
          {body}
        </button>
      ) : href ? (
        <Link href={href} className={className}>
          {body}
        </Link>
      ) : (
        <div className={cn(className, "hover:bg-transparent active:bg-transparent")}>{body}</div>
      )}
    </li>
  );
}

/** The game page of the personal area. */
export function gameHref(gameId: string) {
  return `/jogos/${gameId}`;
}

export function profileHref(userId: string) {
  return `/perfil/${userId}`;
}
