"use client";

import { useEffect, useRef, useState } from "react";
import { Ellipsis, NotebookPen, Star } from "lucide-react";
import {
  clubDesktopLabels,
  currentRating,
  latestRegistro,
  statusChoices,
  type GameAction,
  type GameStatus,
} from "@clube-do-jogo/domain";
import { useGameRegistros, useNoteTimes } from "@clube-do-jogo/client";
import type { DiaryGame } from "@clube-do-jogo/data";
import Link from "@/components/app-link";
import { notesHref, registrosHref } from "@/components/diary/parts";
import { personal } from "@/components/diary/scope";
import { Stars } from "@/components/diary/stars";
import { RegistroActions } from "@/components/registros/registro-actions";
import { useGameActions } from "@/components/registros/use-game-actions";
import { SlidingIndicator } from "@/components/ui/indicator";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useNav } from "@/hooks/use-nav-target";
import { cn } from "@/lib/utils";

const glassPill =
  "scene-glass no-scene-shadow inline-flex h-10 shrink-0 items-center gap-2 rounded-button px-4 text-subhead font-semibold transition-colors duration-150 [&_svg]:size-4 [&_svg]:shrink-0";

export const MonthStatus = personal(function MonthStatus({
  game,
  onStatus,
}: {
  game: DiaryGame;
  onStatus: (status: GameStatus | null) => void;
}) {
  const mine = useGameRegistros(game.id).data;
  const notes = useNoteTimes(game.id).data?.length ?? 0;
  const { run } = useGameActions();
  const nav = useNav();
  const [running, setRunning] = useState(false);
  const status = mine?.status;
  const report = useRef(onStatus);
  useEffect(() => {
    report.current = onStatus;
  });
  useEffect(() => {
    if (status !== undefined) report.current(status);
  }, [status]);

  if (!mine) return <div className="h-10" />;
  const registros = mine.registros;
  const played = status && status !== "want" ? status : null;
  const { choices, others } = played ? statusChoices(played, latestRegistro(registros)) : { choices: [], others: [] };
  const rate = others.find((action) => action.id === "rate");
  const more = others.filter((action) => action !== rate);
  const rating = currentRating(registros);

  const act = (action: GameAction) => {
    if (running) return;
    setRunning(true);
    void run(game, action).finally(() => setRunning(false));
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {played ? (
        <div role="group" aria-label={`Seu andamento em ${game.title}`} className="month-status no-scene-shadow relative inline-flex rounded-button p-[3px]">
          <SlidingIndicator
            watch={played}
            find={(root) => root.querySelector("[aria-pressed='true']")}
            className="month-status-thumb rounded-[max(0px,calc(var(--r-button)-3px))]"
          />
          {choices.map((choice) => (
            <button
              key={choice.status}
              type="button"
              aria-pressed={choice.selected}
              disabled={!choice.selected && !choice.action}
              onClick={() => choice.action && act(choice.action)}
              className="month-status-choice relative z-10 h-[34px] whitespace-nowrap rounded-[max(0px,calc(var(--r-button)-3px))] px-[15px] text-subhead font-medium transition-colors duration-150"
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : (
        <RegistroActions game={game} registros={mine} className="[&>button]:flex-none [&>button]:px-5" />
      )}
      {rate && (
        <button type="button" onClick={() => act(rate)} className={glassPill}>
          <Star aria-hidden />
          {rate.label}
        </button>
      )}
      {rating !== null && (
        <Link href={registrosHref(game.id)} className={cn(glassPill, "px-3.5")}>
          <Stars rating={rating} size="sm" />
        </Link>
      )}
      <Link href={notesHref(game.id)} className={glassPill}>
        <NotebookPen aria-hidden />
        <span className="month-note-label">{clubDesktopLabels.note}</span>
        {notes > 0 && <span className="tabular opacity-70">{notes}</span>}
      </Link>
      {(more.length > 0 || registros.length > 0) && (
        <Menu>
          <MenuTrigger asChild>
            <button type="button" aria-label={clubDesktopLabels.moreActions} title={clubDesktopLabels.moreActions} className={cn(glassPill, "w-10 justify-center px-0")}>
              <Ellipsis aria-hidden />
            </button>
          </MenuTrigger>
          <MenuContent>
            {more.map((action) => (
              <MenuItem key={action.id} onSelect={() => act(action)}>
                {action.label}
              </MenuItem>
            ))}
            {registros.length > 0 && <MenuItem onSelect={() => nav.push(registrosHref(game.id))}>{clubDesktopLabels.registros}</MenuItem>}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
});
