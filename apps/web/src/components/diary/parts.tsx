"use client";

import { useState } from "react";
import { EyeOff, Globe, Lock, MessageSquareText, UsersRound } from "lucide-react";
import {
  DIARY_VISIBILITY_HINTS,
  DIARY_VISIBILITY_LABELS,
  GAME_STATUS_LABELS,
  groupEntriesByMonth,
  registroDateLabel,
  profileLabels,
  registroCount,
  todayISO,
  type DiaryVisibility,
  type GameLog,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { GameInfoLink } from "@/components/game/game-info-link";
import { Bubble } from "@/components/ui/bubble";
import { CoverCard } from "@/components/ui/cover-card";
import { Poster } from "@/components/ui/poster";
import { Segmented } from "@/components/ui/segmented";
import { useDesktop } from "@/hooks/use-desktop";
import { useGradualList } from "@/hooks/use-gradual-list";
import type { DiaryEntry } from "@clube-do-jogo/data";
import { dayParts } from "@clube-do-jogo/domain";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { Stars } from "./stars";

const visibilityIcons = { public: Globe, followers: UsersRound, private: Lock } as const;

export function VisibilityTag({ visibility, className }: { visibility: DiaryVisibility; className?: string }) {
  const Icon = visibilityIcons[visibility];
  return (
    <span className={cn("inline-flex items-center gap-1 text-footnote text-label-2", className)}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {DIARY_VISIBILITY_LABELS[visibility]}
    </span>
  );
}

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
      <p className="mt-1.5 px-1 text-footnote text-label-2">{DIARY_VISIBILITY_HINTS[value]}</p>
    </div>
  );
}

export function ReviewText({
  text,
  masked,
  clamp,
  plain,
  className,
}: {
  text: string;
  masked: boolean;
  clamp?: boolean;
  plain?: boolean;
  className?: string;
}) {
  const [revealed, setRevealed] = useState(false);
  if (masked && !revealed)
    return (
      <div className={cn("flex min-h-11 items-center justify-between gap-3 rounded-[max(0px,calc(var(--r-card)-0.25rem))] bg-fill-3 pl-3 pr-1", className)}>
        <span className="inline-flex min-w-0 items-center gap-2 text-subhead text-label-2">
          <EyeOff aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{profileLabels.spoilers}</span>
        </span>
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="hit h-9 shrink-0 rounded-button px-3 text-subhead font-medium text-accent-text transition-colors hover:bg-fill-4"
        >
          {profileLabels.reveal}
        </button>
      </div>
    );
  if (plain) return <p className={cn("line-clamp-3 text-subhead text-label [overflow-wrap:anywhere]", className)}>{text}</p>;
  return (
    <Bubble className={className}>
      <span className={cn("block whitespace-pre-line text-callout text-label [overflow-wrap:anywhere]", clamp && "line-clamp-4")}>
        {text}
      </span>
    </Bubble>
  );
}

export function LogMarks({ log, className }: { log: Pick<GameLog, "rating" | "review">; className?: string }) {
  if (!log.rating && !log.review) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-label-2", className)}>
      <Stars rating={log.rating} size="sm" />
      {log.review && (
        <span role="img" aria-label={profileLabels.hasReview} className="inline-flex">
          <MessageSquareText aria-hidden className="size-3.5" />
        </span>
      )}
    </span>
  );
}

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
  const { day, weekday } = dayParts(entry);
  const body = (
    <>
      {showDay && (
        <span className="flex w-9 shrink-0 flex-col items-center" aria-label={registroDateLabel(entry, todayISO())}>
          <span aria-hidden className={cn("tabular text-title2 font-semibold leading-6", weekday ? "text-label" : "text-label-4")}>
            {day}
          </span>
          <span aria-hidden className="text-caption text-label-2">
            {weekday}
          </span>
        </span>
      )}
      <Poster src={entry.game.image_url} title={entry.game.title} thumb className="w-11" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-body text-label">{entry.game.title}</span>
          {entry.game.release_year ? <span className="tabular shrink-0 text-footnote text-label-2">{entry.game.release_year}</span> : null}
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
    <li className={onOpen ? "flex items-center" : undefined}>
      {onOpen ? (
        <>
          <button type="button" onClick={onOpen} className={cn(className, "min-w-0 flex-1")}>
            {body}
          </button>
          <GameInfoLink gameId={entry.game.id} title={entry.game.title} className="mr-1" />
        </>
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

function DiaryCard({ entry, onOpen }: { entry: DiaryEntry; onOpen: () => void }) {
  return (
    <li className="min-w-0">
      <CoverCard game={entry.game} coverClassName="w-[5.5rem]" className="h-[8.25rem]" bodyClassName="px-4 py-3">
        <div className="flex min-w-0 items-start gap-1">
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-[inherit]">
            <span className="line-clamp-2 whitespace-normal text-subhead font-semibold leading-tight text-label [overflow-wrap:anywhere]">{entry.game.title}</span>
          </button>
          <GameInfoLink gameId={entry.game.id} title={entry.game.title} size="sm" className="relative z-10 -mr-2 -mt-1" />
        </div>
        <LogMarks log={entry} className="mt-1.5" />
        <span className="tabular mt-auto truncate text-footnote text-label-2">
          {[registroDateLabel(entry, todayISO()), entry.status_after && GAME_STATUS_LABELS[entry.status_after]].filter(Boolean).join(" · ")}
        </span>
      </CoverCard>
    </li>
  );
}

export function DiaryMonths({ entries, onOpen }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void }) {
  const desktop = useDesktop();
  const shown = useGradualList(entries, 10);
  const totals = new Map(groupEntriesByMonth(entries).map((month) => [month.key, month.entries.length]));
  return groupEntriesByMonth(shown).map((month) => {
    const total = totals.get(month.key) ?? month.entries.length;
    return (
      <section key={month.key} aria-label={month.label}>
        <div className="mb-1.5 flex items-end justify-between gap-3 px-4 min-[900px]:mb-3 min-[900px]:justify-start min-[900px]:px-0">
          <h2 className="list-title">{month.label}</h2>
          <span className="tabular text-footnote text-label-2">
            {registroCount(total)}
          </span>
        </div>
        {desktop ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))] gap-4">
            {month.entries.map((entry) => (
              <DiaryCard key={entry.id} entry={entry} onOpen={() => onOpen(entry)} />
            ))}
          </ul>
        ) : (
          <ul className="card divide-y divide-separator overflow-hidden">
            {month.entries.map((entry) => (
              <DiaryRow key={entry.id} entry={entry} onOpen={() => onOpen(entry)} />
            ))}
          </ul>
        )}
      </section>
    );
  });
}

export function notesHref(gameId: string) {
  return `${gameHref(encodeURIComponent(gameId))}/anotacoes`;
}

export function registrosHref(gameId: string) {
  return `${gameHref(encodeURIComponent(gameId))}/registros`;
}

export function profileHref(userId: string) {
  return `/perfil/${userId}`;
}
