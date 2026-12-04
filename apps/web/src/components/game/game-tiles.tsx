"use client";

import { AnimatePresence, motion } from "motion/react";
import { Bookmark, ListPlus, NotebookPen } from "lucide-react";
import { canWant, GAME_STATUS_LABELS, type GameStatus } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { notesHref } from "@/components/diary/parts";
import { useFavorite } from "@/components/diary/use-favorite";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { useGameActions } from "@/components/registros/use-game-actions";
import { LikeButton } from "@/components/ui/like";
import type { DiaryGame } from "@/lib/diary";
import { easeOutExpo } from "@/lib/motion";
import { cn } from "@/lib/utils";

const tileClass =
  "flex h-[3.75rem] w-full flex-col items-center justify-center gap-1 whitespace-nowrap text-caption text-label-2 transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3";
const move = { duration: 0.25, ease: easeOutExpo } as const;

function Tile({ children }: { children: React.ReactNode }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={move}
      className="min-w-0 flex-1 basis-0"
    >
      {children}
    </motion.li>
  );
}

export function GameTiles({ game, status, onAddToList, className }: { game: DiaryGame; status: GameStatus | null; onAddToList: () => void; className?: string }) {
  const favorite = useFavorite(game.id);
  const { setFavorite } = useDiaryActions();
  const { want } = useGameActions();
  const wanted = status === "want";
  return (
    <ul className={cn("card flex overflow-hidden", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {canWant(status) && (
          <Tile key="want">
            <button type="button" aria-pressed={wanted} onClick={() => void want(game, !wanted)} className={tileClass}>
              <Bookmark aria-hidden className={cn("size-[1.375rem]", wanted ? "fill-current text-accent-text" : "text-label")} />
              {GAME_STATUS_LABELS.want}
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
            Favorito
          </LikeButton>
        </Tile>
        <Tile key="list">
          <button type="button" onClick={onAddToList} className={tileClass}>
            <ListPlus aria-hidden className="size-[1.375rem] text-label" />
            Lista
          </button>
        </Tile>
        <Tile key="notes">
          <Link href={notesHref(game.id)} className={tileClass}>
            <NotebookPen aria-hidden className="size-[1.375rem] text-label" />
            Anotar
          </Link>
        </Tile>
      </AnimatePresence>
    </ul>
  );
}
