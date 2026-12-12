"use client";

import type { ComponentProps } from "react";
import { gamePreview, usePrefetchGame } from "@clube-do-jogo/client";
import Link from "@/components/app-link";
import { gameHref } from "@/lib/sections";

export type LinkedGame = { id: string; title: string; image_url?: string | null; release_year?: number | null };

export function useGameWarmup() {
  const prefetch = usePrefetchGame();
  return (game: LinkedGame) => prefetch({ ...game, release_year: game.release_year ?? gamePreview(game.id)?.release_year ?? null });
}

export function GameLink({ game, onPointerDown, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { game: LinkedGame }) {
  const warm = useGameWarmup();
  return (
    <Link
      {...props}
      href={gameHref(game.id)}
      onPointerDown={(event) => {
        warm(game);
        onPointerDown?.(event);
      }}
    />
  );
}
