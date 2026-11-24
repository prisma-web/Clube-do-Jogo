"use client";

import { useEffect, useRef, useState } from "react";
import { Clock, Crown, NotebookPen, NotebookText } from "lucide-react";
import Link from "@/components/app-link";
import { SectionLink } from "@/components/section-link";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { personal, useDiary } from "@/components/diary/scope";
import { progressMeta, progressSummary, type ClassProgressRow } from "@/components/progress-list";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchGameDiary, type DiaryGame, type GameDiary } from "@/lib/diary";
import type { ClubCycle, Game } from "@/lib/types";
import { dayDistance } from "@/lib/when";
import { cn, formatMonth, formatShortDate } from "@/lib/utils";
import type { GameStatus } from "@clube-do-jogo/domain";

/** "Faltam 6 dias", "Termina amanhã", "Termina hoje"; for a closed cycle, its dates. */
function cycleTiming(cycle: ClubCycle, past: boolean) {
  if (past) {
    const start = cycle.started_at ? formatShortDate(cycle.started_at) : null;
    const end = cycle.closed_at || cycle.ends_at;
    return start && end ? `${start} – ${formatShortDate(end)}` : formatMonth(cycle.month);
  }
  if (!cycle.ends_at) return cycle.started_at ? `Desde ${formatShortDate(cycle.started_at)}` : null;
  const days = dayDistance(new Date(cycle.ends_at));
  if (days > 1) return `Faltam ${days} dias`;
  if (days === 1) return "Termina amanhã";
  if (days === 0) return "Termina hoje";
  return "Encerrando";
}

/** The class on the cover: each member's avatar with a ring for where their diary is on the game. */
function MemberStrip({ rows, href, max = 7 }: { rows: readonly ClassProgressRow[]; href?: string; max?: number }) {
  const shown = rows.slice(0, max);
  const rest = rows.length - shown.length;
  const summary = progressSummary(rows) || "Ninguém começou ainda";
  const label = `Progresso do clube: ${rows
    .map((row) => `${row.profile.name || "Membro"}, ${progressMeta[row.status].label.toLowerCase()}`)
    .join("; ")}`;
  const content = (
    <>
      <span aria-hidden className="flex items-center gap-1.5">
        {shown.map((row) => (
          <span key={row.user_id} className="cycle-hero-member" data-status={row.status}>
            <Avatar
              src={row.profile.avatar_url}
              crop={row.profile.avatar_crop}
              name={row.profile.name}
              className="size-8 text-[10px]"
            />
          </span>
        ))}
        {rest > 0 && (
          <span className="cycle-hero-member tabular inline-flex size-8 items-center justify-center rounded-full bg-fill-2 text-caption2 font-semibold text-label-2">
            +{rest}
          </span>
        )}
      </span>
      <span aria-hidden className="truncate text-footnote font-medium text-label-2">
        {summary}
      </span>
    </>
  );
  const className = "flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:justify-start";
  const linkClass = cn(className, "rounded-button transition-opacity hover:opacity-85");
  // A section of this page ("#progresso") scrolls to it on every tap; anything else navigates.
  return href?.startsWith("#") ? (
    <SectionLink section={href.slice(1)} aria-label={label} className={linkClass}>
      {content}
    </SectionLink>
  ) : href ? (
    <Link href={href} aria-label={label} className={linkClass}>
      {content}
    </Link>
  ) : (
    <div role="img" aria-label={label} className={className}>
      {content}
    </div>
  );
}

/**
 * The member's own progress on the cycle's game, which lives in their diary: "Registrar" (the diary's log
 * sheet), the status menu and their notes for the game. `onStatus` reports the diary status as it changes
 * (the same cache the menu updates), so the class strip can show it before the database projects it.
 */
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
  const [logOpen, setLogOpen] = useState(false);
  const diary = useStaleQuery<GameDiary>(
    diaryKeys.game(game.id),
    () => (isDemo ? Promise.resolve({ status: null, logs: [] }) : fetchGameDiary(supabase, userId!, game.id)),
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
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-center gap-2 sm:justify-start">
      <Button onClick={() => setLogOpen(true)} className="px-5">
        <NotebookPen aria-hidden />
        Registrar
      </Button>
      <GameStatusMenu game={game} />
      <ButtonLink href={`/jogos/${game.id}/anotacoes`} variant="plain" className="px-3">
        <NotebookText aria-hidden />
        Suas anotações
      </ButtonLink>
      <LogGameSheet open={logOpen} onOpenChange={setLogOpen} game={game} onSaved={() => onLogged?.()} />
    </div>
  );
});

/**
 * The game of a cycle as the club's centrepiece: the cover blurred across the card, a crowned chip with the
 * month, a large cover and title, the time left, the class on the game and (open cycle) the member's own
 * progress. Each theme gives it its own finish (`.cycle-hero*` in styles/themes).
 */
export function CycleHero({
  game,
  cycle,
  past = false,
  rows,
  progressHref,
  actions,
  headingLevel = 2,
}: {
  game: Game;
  cycle: ClubCycle;
  past?: boolean;
  /** The class's progress (the strip is omitted until it is known; its height is reserved). */
  rows?: readonly ClassProgressRow[];
  progressHref?: string;
  actions?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const cover = game.image_url?.trim() || null;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const timing = cycleTiming(cycle, past);
  return (
    <section aria-label={`Jogo do ciclo: ${game.title}`} className="cycle-hero" data-past={past || undefined}>
      {cover && (
        <div aria-hidden className="cycle-hero-backdrop">
          <img src={cover} alt="" />
        </div>
      )}
      <div aria-hidden className="cycle-hero-shade" />
      <div className="relative grid justify-items-center gap-x-8 px-5 pb-6 pt-6 text-center sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:justify-items-start sm:px-8 sm:py-8 sm:text-left">
        <Link
          href={`/jogos/${game.id}`}
          aria-label={`Ficha de ${game.title}`}
          className="cycle-hero-cover-link order-2 mt-4 block w-[9.5rem] sm:order-none sm:row-span-2 sm:mt-0 sm:w-48 min-[1100px]:w-52"
        >
          {cover ? (
            <img src={cover} alt="" className="cycle-hero-cover aspect-[3/4] w-full object-cover" />
          ) : (
            <span className="cycle-hero-cover grid aspect-[3/4] w-full place-items-center bg-fill-3 px-3 text-subhead font-medium text-label-2">
              {game.title}
            </span>
          )}
        </Link>
        <div className="order-1 flex min-w-0 flex-col items-center sm:order-none sm:items-start sm:self-end">
          <p className="cycle-hero-chip">
            <Crown aria-hidden className="cycle-hero-crown size-4" strokeWidth={1.8} />
            {past ? `Jogo de ${formatMonth(cycle.month)}` : `Jogo do ciclo · ${formatMonth(cycle.month, { includeYear: false })}`}
          </p>
        </div>
        <div className="order-3 flex w-full min-w-0 flex-col items-center sm:order-none sm:items-start sm:self-start">
          <Heading className="cycle-hero-title font-display mt-4 max-w-xl text-label [overflow-wrap:anywhere] sm:mt-3">
            <Link href={`/jogos/${game.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-4">
              {game.title}
            </Link>
          </Heading>
          {game.description && (
            <p className="cycle-hero-description mt-2 line-clamp-2 max-w-lg text-subhead text-label-2">
              {game.description}
            </p>
          )}
          {timing && (
            <p className="cycle-hero-timing mt-3 inline-flex min-h-7 items-center gap-1.5 rounded-button px-3 text-footnote font-semibold">
              <Clock aria-hidden className="size-3.5" strokeWidth={2.4} />
              {timing}
            </p>
          )}
          {/* The strip keeps its height while the class loads: nothing below moves when it arrives. */}
          <div className="mt-3 min-h-11 w-full">
            {rows && rows.length > 0 && <MemberStrip rows={rows} href={progressHref} />}
          </div>
          {actions && <div className="mt-4 w-full">{actions}</div>}
        </div>
      </div>
    </section>
  );
}
