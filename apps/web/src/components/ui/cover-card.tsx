import type { ReactNode } from "react";
import { GameCover } from "@/components/game-cover";
import { cn } from "@/lib/utils";

type CoverGame = { id?: string; title: string; image_url?: string | null };

export function EdgeCover({ game, className, eager }: { game: CoverGame; className?: string; eager?: boolean }) {
  const src = game.image_url?.trim() || undefined;
  return (
    <span className={cn("relative block shrink-0 overflow-hidden bg-fill-3", className)}>
      <GameCover src={src} alt={`Capa de ${game.title}`} loading={eager ? "eager" : "lazy"} className="absolute inset-0 size-full object-cover" />
    </span>
  );
}

export function CoverCard({
  game,
  coverClassName = "w-[7.75rem]",
  className,
  bodyClassName,
  children,
}: {
  game: CoverGame;
  coverClassName?: string;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("card group relative flex overflow-hidden p-0 transition-colors duration-150 hover:bg-bg-3", className)}>
      <EdgeCover game={game} className={cn("aspect-[2/3] self-stretch", coverClassName)} />
      <div className={cn("flex min-w-0 flex-1 flex-col px-[1.125rem] pb-3.5 pt-4", bodyClassName)}>{children}</div>
    </div>
  );
}

export const COVER_ROW = 4;

export function CoverRow({ covers, className }: { covers: readonly CoverGame[]; className?: string }) {
  return (
    <span aria-hidden className={cn("cover-row pointer-events-none", className)}>
      {Array.from({ length: COVER_ROW }).map((_, index) => {
        const game = covers[index];
        return game ? <EdgeCover key={game.id ?? index} game={game} /> : <span key={index} className="bg-fill-4" />;
      })}
    </span>
  );
}

export function CoverTint({ src, className }: { src?: string | null; className?: string }) {
  if (!src?.trim()) return null;
  return (
    <span aria-hidden className={cn("cover-tint", className)}>
      <img src={src} alt="" decoding="async" />
    </span>
  );
}
