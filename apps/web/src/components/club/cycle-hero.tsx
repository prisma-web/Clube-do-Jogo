"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, NotebookPen, NotebookText, Play, Star } from "lucide-react";
import Link from "@/components/app-link";
import { SectionLink } from "@/components/section-link";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { personal, useDiary } from "@/components/diary/scope";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { notesHref } from "@/components/game/your-summary";
import { progressMeta, type ClassProgressRow } from "@/components/progress-list";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchGameDiary, fetchGameNotesCount, type DiaryGame, type GameDiary } from "@/lib/diary";
import type { ClubCycle, Game } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  cycleGameName,
  cycleNextStep,
  cycleNextStepLabels,
  cycleTiming,
  gameCoverUrl,
  groupProgress,
  type GameStatus,
} from "@clube-do-jogo/domain";

const MAX_FACES = 7;

const faceMark = {
  finished: { Icon: Check, tone: "tone-positive" },
  started: { Icon: Play, tone: "tone-info" },
} as const;

function ClubFaces({ rows, href, onOpen }: { rows: readonly ClassProgressRow[]; href?: string; onOpen?: () => void }) {
  const label = `Progresso do clube: ${rows
    .map((row) => `${row.profile.name || "Membro"}, ${progressMeta[row.status].label.toLowerCase()}`)
    .join("; ")}`;
  const people = groupProgress(rows).flatMap((group) => group.rows);
  const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people;
  const content = (
    <>
      <span aria-hidden className="flex min-w-0 flex-1 items-center gap-1.5">
        {shown.map((row) => {
          const mark = row.status === "not_started" ? null : faceMark[row.status];
          return (
            <span key={row.user_id} className="relative shrink-0">
              <Avatar
                src={row.profile.avatar_url}
                crop={row.profile.avatar_crop}
                name={row.profile.name}
                className="size-9 text-[11px] max-[370px]:size-8"
              />
              {mark && (
                <span
                  className={cn(
                    mark.tone,
                    "tone-text absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-current shadow-[0_0_0_2px_var(--bg-2)]",
                  )}
                >
                  <mark.Icon className="size-2.5 fill-current text-bg-2" strokeWidth={4} />
                </span>
              )}
            </span>
          );
        })}
        {people.length > shown.length && (
          <span className="tabular grid size-9 shrink-0 place-items-center rounded-full bg-fill-3 text-footnote font-semibold text-label-2 max-[370px]:size-8">
            +{people.length - shown.length}
          </span>
        )}
      </span>
      {(onOpen || href) && <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />}
    </>
  );
  const className = "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control text-left";
  const linkClass = cn(className, "transition-opacity hover:opacity-85");
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={label} className={linkClass}>
      {content}
    </button>
  ) : href?.startsWith("#") ? (
    <SectionLink section={href.slice(1)} aria-label={label} className={linkClass}>
      {content}
    </SectionLink>
  ) : (
    <div role="img" aria-label={label} className={className}>
      {content}
    </div>
  );
}

export const CycleActions = personal(function CycleActions({
  game,
  onStatus,
  onLogged,
}: {
  game: DiaryGame;
  onStatus?: (status: GameStatus | null) => void;
  onLogged?: () => void;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const { setStatus } = useDiaryActions();
  const [logOpen, setLogOpen] = useState(false);
  const diary = useStaleQuery<GameDiary>(
    diaryKeys.game(game.id),
    () => (isDemo ? Promise.resolve({ status: null, logs: [] }) : fetchGameDiary(supabase, userId!, game.id)),
    Boolean(userId),
  );
  const notes = useStaleQuery<number>(
    diaryKeys.gameNotes(game.id),
    () => (isDemo ? Promise.resolve(0) : fetchGameNotesCount(supabase, userId!, game.id)),
    Boolean(userId),
  );
  const status = diary.data ? diary.data.status : undefined;
  const report = useRef(onStatus);
  useEffect(() => {
    report.current = onStatus;
  });
  useEffect(() => {
    if (status !== undefined) report.current?.(status);
  }, [status]);
  const step = cycleNextStep(status ?? null, Boolean(diary.data?.logs.some((log) => log.rating)));
  const starts = step === "start" || step === "resume";
  const StepIcon = starts ? Play : step === "rate" ? Star : NotebookPen;
  const half = "w-full min-w-0 justify-between px-3.5 text-callout min-[720px]:w-auto";
  return (
    <div className="grid grid-cols-2 gap-2 min-[720px]:flex min-[720px]:flex-wrap">
      {diary.data === undefined && diary.status !== "error" ? (
        <span className="col-span-2 h-12 min-[720px]:h-11 min-[720px]:w-40" />
      ) : (
        <Button
          variant={step === "done" ? "tinted" : "filled"}
          onClick={() => (starts ? void setStatus(game, "playing", status ?? null) : setLogOpen(true))}
          className="col-span-2 h-12 min-[720px]:h-11"
        >
          <StepIcon aria-hidden className={starts ? "fill-current" : undefined} />
          {cycleNextStepLabels[step]}
        </Button>
      )}
      <GameStatusMenu game={game} className={cn(half, "min-[720px]:min-w-[9.75rem]")} />
      <ButtonLink href={notesHref(game.id)} variant="gray" className={half}>
        <span className="inline-flex min-w-0 items-center gap-2">
          <NotebookText aria-hidden className="max-[419px]:hidden" />
          <span className="truncate">Anotações</span>
        </span>
        <span className="inline-flex items-center gap-0.5 text-label-2">
          {notes.data ? <span className="tabular font-medium">{notes.data}</span> : null}
          <ChevronRight aria-hidden />
        </span>
      </ButtonLink>
      <LogGameSheet open={logOpen} onOpenChange={setLogOpen} game={game} onSaved={() => onLogged?.()} />
    </div>
  );
});

function CoverGlow({ src }: { src: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 opacity-30 [mask-image:linear-gradient(to_top,#000,transparent_75%)]"
    >
      <img
        src={gameCoverUrl(src)}
        alt=""
        decoding="async"
        className="absolute left-1/2 top-1/2 size-16 origin-center -translate-x-1/2 -translate-y-1/2 scale-[16] object-cover blur-[6px] will-change-transform"
      />
    </span>
  );
}

export function CycleHero({
  game,
  cycle,
  past = false,
  rows,
  progressHref,
  onOpenProgress,
  actions,
  headingLevel = 2,
}: {
  game: Game;
  cycle: ClubCycle;
  past?: boolean;
  rows?: readonly ClassProgressRow[];
  progressHref?: string;
  onOpenProgress?: () => void;
  actions?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const [brokenArt, setBrokenArt] = useState<string | null>(null);
  const screenshot = game.screenshot_urls?.[0]?.trim() || null;
  const art = screenshot === brokenArt ? null : screenshot;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  return (
    <section
      aria-label={`${name}: ${game.title}`}
      className={cn("card relative isolate overflow-hidden", art && "min-[720px]:grid min-[720px]:grid-cols-[minmax(0,1fr)_42%]")}
    >
      {game.image_url && <CoverGlow src={game.image_url} />}
      {art && (
        <div className="relative aspect-[5/2] bg-fill-3 min-[720px]:order-2 min-[720px]:aspect-auto">
          <img
            src={art}
            alt=""
            onError={() => setBrokenArt(art)}
            className="absolute inset-0 size-full object-cover"
          />
        </div>
      )}
      <div className="relative space-y-4 p-4 sm:p-6">
        <div className="flex gap-4 sm:gap-6">
          <Link
            href={`/jogos/${game.id}`}
            aria-label={`Ficha de ${game.title}`}
            className={cn("block w-28 shrink-0 self-start sm:w-36", art && "-mt-14 min-[720px]:mt-0")}
          >
            <Poster
              src={game.image_url}
              title={game.title}
              className={cn("w-full", art && "shadow-[0_0_0_3px_var(--bg-2)] min-[720px]:shadow-none")}
            />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-subhead text-label-2">{name}</p>
            <Heading className="font-display mt-0.5 text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">
              <Link href={`/jogos/${game.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-4">
                {game.title}
              </Link>
            </Heading>
            <CustomGameBadge game={game} className="mt-2" />
            {timing && <p className="tabular mt-1 text-subhead font-medium text-label">{timing}</p>}
            {game.description && (
              <p className="mt-2 hidden max-w-lg text-subhead text-label-2 sm:line-clamp-2">{game.description}</p>
            )}
          </div>
        </div>
        {actions}
        <div id={onOpenProgress ? "progresso" : undefined} className="min-h-11">
          {rows && rows.length > 0 && <ClubFaces rows={rows} href={progressHref} onOpen={onOpenProgress} />}
        </div>
      </div>
    </section>
  );
}
