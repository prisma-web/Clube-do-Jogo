"use client";

import { Bookmark, Check, ChevronsUpDown, CircleCheckBig, CirclePause, CircleSlash, Ellipsis, Gamepad2, Trash2, Trophy } from "lucide-react";
import { GAME_STATUSES, GAME_STATUS_LABELS, type GameStatus } from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button, IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { diaryKeys, fetchGameDiary, type DiaryGame, type GameDiary } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

export const statusIcons: Record<GameStatus, typeof Bookmark> = {
  want: Bookmark,
  playing: Gamepad2,
  paused: CirclePause,
  finished: CircleCheckBig,
  completed: Trophy,
  abandoned: CircleSlash,
};

/**
 * The person's status for one game (Quero jogar, Jogando, Pausado, Finalizado, 100%, Abandonado) as a
 * pull-down menu. The change is optimistic and the toast offers "Desfazer".
 *
 * - Default: a button that names the current status (game page, next to "Registrar").
 * - `compact`: a round "…" button for the corner of a poster.
 * - `row`: a list row ("Status ··· Pausado ⇅") for an inset grouped card (the game page's summary).
 * - `status`: pass it when the caller already has it (a shelf); otherwise the menu loads it.
 * - `extra`: more menu items for the same game (e.g. "Registrar"), shown above the statuses.
 */
export const GameStatusMenu = personal(function GameStatusMenu({
  game,
  status: known,
  compact,
  row,
  extra,
  className,
}: {
  game: DiaryGame;
  status?: GameStatus | null;
  compact?: boolean;
  row?: boolean;
  extra?: React.ReactNode;
  className?: string;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const actions = useDiaryActions();
  const query = useStaleQuery<GameDiary>(
    diaryKeys.game(game.id),
    () => (isDemo ? Promise.resolve({ status: null, logs: [] }) : fetchGameDiary(supabase, userId!, game.id)),
    Boolean(userId) && known === undefined,
  );
  const loading = known === undefined && query.data === undefined;
  const status = known !== undefined ? known : (query.data?.status ?? null);
  const Icon = status ? statusIcons[status] : Bookmark;

  return (
    <Menu>
      <MenuTrigger asChild>
        {compact ? (
          <IconButton label={`Status de ${game.title}`} variant="glass" size="sm" className={className}>
            <Ellipsis />
          </IconButton>
        ) : row ? (
          <button
            type="button"
            disabled={loading}
            aria-label={status ? `Status: ${GAME_STATUS_LABELS[status]}. Alterar` : "Definir status do jogo"}
            className={cn(
              "flex min-h-11 w-full items-center gap-3 px-4 text-left transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3",
              className,
            )}
          >
            <Icon aria-hidden className="size-5 shrink-0 text-label-2" />
            <span className="min-w-0 flex-1 truncate py-2.5 text-body text-label">Status</span>
            <span className={cn("truncate text-body", status ? "text-label-2" : "text-accent-text")}>
              {loading ? "" : status ? GAME_STATUS_LABELS[status] : "Definir"}
            </span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-label-3" />
          </button>
        ) : (
          <Button
            variant={status ? "gray" : "tinted"}
            disabled={loading}
            aria-label={status ? `Status: ${GAME_STATUS_LABELS[status]}. Alterar` : "Definir status do jogo"}
            // Fixed minimum width: the label arriving (or changing) does not move the buttons beside it.
            className={cn("min-w-[9.75rem] justify-between px-4", className)}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Icon aria-hidden />
              <span className="truncate">{loading ? "Status" : status ? GAME_STATUS_LABELS[status] : "Status"}</span>
            </span>
            <ChevronsUpDown aria-hidden className="text-label-3" />
          </Button>
        )}
      </MenuTrigger>
      <MenuContent align={compact || row ? "end" : "start"}>
        {extra}
        {extra && <MenuSeparator />}
        <MenuLabel>Status no seu diário</MenuLabel>
        {GAME_STATUSES.map((option) => {
          const OptionIcon = statusIcons[option];
          const selected = option === status;
          return (
            <MenuItem
              key={option}
              onSelect={() => void actions.setStatus(game, option, status)}
              icon={selected ? <Check className="text-accent-text" /> : <OptionIcon />}
              className={selected ? "font-semibold" : undefined}
            >
              {GAME_STATUS_LABELS[option]}
              {selected && <span className="sr-only"> (atual)</span>}
            </MenuItem>
          );
        })}
        {status && (
          <>
            <MenuSeparator />
            <MenuItem destructive onSelect={() => void actions.setStatus(game, null, status)} icon={<Trash2 />}>
              Remover status
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
});
