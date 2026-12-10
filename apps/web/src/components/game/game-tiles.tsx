"use client";

import { AnimatePresence, motion } from "motion/react";
import { Bookmark, CircleCheck, ListPlus, NotebookPen } from "lucide-react";
import { addToVoteLabels, canWant, GAME_STATUS_LABELS, type GameStatus } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useClub } from "@/components/club-context";
import { useAddToVote } from "@/components/game/add-to-vote";
import { notesHref } from "@/components/diary/parts";
import { useFavorite } from "@/components/diary/use-favorite";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { useGameActions } from "@/components/registros/use-game-actions";
import { LikeButton } from "@/components/ui/like";
import type { DiaryGame } from "@clube-do-jogo/data";
import { easeOutExpo } from "@/lib/motion";
import { cn } from "@/lib/utils";

const tileClass =
  "flex h-[3.75rem] w-full flex-col items-center justify-center gap-1 whitespace-nowrap !normal-case !tracking-normal text-caption text-label-2 transition-colors @max-[22rem]:text-[0.6875rem] duration-100 hover:bg-fill-4 active:bg-fill-3";
const labelClass = "max-w-full truncate";
const move = { duration: 0.25, ease: easeOutExpo } as const;

function Tile({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={move}
      className={cn("min-w-0 basis-0", wide ? "grow-[1.25] @max-[22rem]:grow-[1.5]" : "grow")}
    >
      {children}
    </motion.li>
  );
}

export function GameTiles({ game, status, onAddToList, className }: { game: DiaryGame; status: GameStatus | null; onAddToList: () => void; className?: string }) {
  const favorite = useFavorite(game.id);
  const { setFavorite } = useDiaryActions();
  const { want } = useGameActions();
  const { clubs } = useClub();
  const addToVote = useAddToVote();
  const wanted = status === "want";
  return (
    <ul className={cn("card @container flex overflow-hidden", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {canWant(status) && (
          <Tile key="want" wide>
            <button type="button" aria-pressed={wanted} onClick={() => void want(game, !wanted)} className={tileClass}>
              <Bookmark aria-hidden className={cn("size-[1.375rem]", wanted ? "fill-current text-accent-text" : "text-label")} />
              <span className={labelClass}>{GAME_STATUS_LABELS.want}</span>
            </button>
          </Tile>
        )}
        <Tile key="favorite">
          <LikeButton
            liked={favorite.data ?? false}
            onLikedChange={(next) => void setFavorite(game, next)}
            heartClassName={cn("text-[1.375rem]", !favorite.data && "text-label")}
            className={tileClass}
          >
            <span className={labelClass}>Favorito</span>
          </LikeButton>
        </Tile>
        <Tile key="list">
          <button type="button" onClick={onAddToList} className={tileClass}>
            <ListPlus aria-hidden className="size-[1.375rem] text-label" />
            <span className={labelClass}>Lista</span>
          </button>
        </Tile>
        {clubs.length > 0 && (
          <Tile key="vote">
            <button type="button" aria-label={addToVoteLabels.action} onClick={() => void addToVote(game)} className={tileClass}>
              <CircleCheck aria-hidden className="size-[1.375rem] text-label" />
              <span className={labelClass}>{addToVoteLabels.short}</span>
            </button>
          </Tile>
        )}
        <Tile key="notes">
          <Link href={notesHref(game.id)} className={tileClass}>
            <NotebookPen aria-hidden className="size-[1.375rem] text-label" />
            <span className={labelClass}>Anotar</span>
          </Link>
        </Tile>
      </AnimatePresence>
    </ul>
  );
}
