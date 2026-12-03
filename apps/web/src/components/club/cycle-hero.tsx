"use client";

import { useEffect, useRef, useState } from "react";
import { NotebookPen, NotebookText } from "lucide-react";
import Link from "@/components/app-link";
import { SectionLink } from "@/components/section-link";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { personal, useDiary } from "@/components/diary/scope";
import { progressMeta, type ClassProgressRow } from "@/components/progress-list";
import { AvatarStack } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchGameDiary, type DiaryGame, type GameDiary } from "@/lib/diary";
import type { ClubCycle, Game } from "@/lib/types";
import { dayDistance } from "@/lib/when";
import { cn, formatMonth, formatShortDate } from "@/lib/utils";
import { cycleGameName, type GameStatus } from "@clube-do-jogo/domain";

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

const statusDot: Record<ClassProgressRow["status"], string> = {
  finished: "bg-sys-green",
  started: "bg-sys-blue",
  not_started: "bg-label-3",
};
const groupOrder = ["finished", "started", "not_started"] as const;
const groupLabel: Record<ClassProgressRow["status"], (count: number) => string> = {
  finished: (count) => (count === 1 ? "finalizou" : "finalizaram"),
  started: () => "jogando",
  not_started: (count) => (count === 1 ? "não começou" : "não começaram"),
};

function MemberStrip({
  rows,
  href,
  onOpen,
}: {
  rows: readonly ClassProgressRow[];
  href?: string;
  onOpen?: () => void;
}) {
  const label = `Progresso do clube: ${rows
    .map((row) => `${row.profile.name || "Membro"}, ${progressMeta[row.status].label.toLowerCase()}`)
    .join("; ")}`;
  const groups = groupOrder
    .map((status) => ({ status, rows: rows.filter((row) => row.status === status) }))
    .filter((group) => group.rows.length > 0);
  const content = groups.map(({ status, rows: members }) => {
    return (
      <span key={status} aria-hidden className="inline-flex flex-col items-start gap-1.5">
        <AvatarStack
          people={members.map((row) => ({ ...row.profile, id: row.user_id }))}
          max={4}
          size="size-8"
        />
        <span className="flex items-center gap-1.5 whitespace-nowrap text-footnote text-label-2">
          <span className={cn("size-2 shrink-0 rounded-full", statusDot[status])} />
          <span className="tabular font-semibold text-label">{members.length}</span>
          {groupLabel[status](members.length)}
        </span>
      </span>
    );
  });
  const className = "flex min-h-11 min-w-0 flex-wrap items-start gap-x-6 gap-y-3 text-left";
  const linkClass = cn(className, "rounded-button transition-opacity hover:opacity-85");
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
    <div className="grid min-h-11 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      <Button onClick={() => setLogOpen(true)} className="px-4 sm:px-5">
        <NotebookPen aria-hidden />
        Registrar
      </Button>
      <GameStatusMenu game={game} className="min-w-0 sm:min-w-[9.75rem]" />
      <ButtonLink href={`/jogos/${game.id}/anotacoes`} variant="plain" className="col-span-2 px-3">
        <NotebookText aria-hidden />
        Suas anotações
      </ButtonLink>
      <LogGameSheet open={logOpen} onOpenChange={setLogOpen} game={game} onSaved={() => onLogged?.()} />
    </div>
  );
});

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
  const art = game.screenshot_urls?.[0]?.trim() || null;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  return (
    <section
      aria-label={`${name}: ${game.title}`}
      className={cn("card overflow-hidden", art && "min-[720px]:grid min-[720px]:grid-cols-[minmax(0,1fr)_42%]")}
    >
      {art && (
        <div className="relative aspect-[5/2] bg-fill-3 min-[720px]:order-2 min-[720px]:aspect-auto">
          <img src={art} alt="" className="absolute inset-0 size-full object-cover" />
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
        <div id={onOpenProgress ? "progresso" : undefined} className="min-h-14 scroll-mt-24">
          {rows && rows.length > 0 && <MemberStrip rows={rows} href={progressHref} onOpen={onOpenProgress} />}
        </div>
        {actions}
      </div>
    </section>
  );
}
