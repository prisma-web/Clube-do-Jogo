"use client";

import type { ComponentProps } from "react";
import { openGameLabel } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { GameCover } from "@/components/game-cover";
import { useGameWarmup } from "@/components/game/game-link";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";

const GRID_COVER_SIZES = "(max-width: 639px) 46vw, (min-resolution: 1.5dppx) 200px, 224px";

export type CoverLinkProps = Omit<ComponentProps<typeof Link>, "href" | "aria-label" | "draggable"> & {
  gameId: string;
  slug?: string | null;
  title: string;
  hidden?: boolean;
};

export function CoverLink({ gameId, slug, title, hidden, className, image, onPointerDown, ...props }: CoverLinkProps & { image?: string | null }) {
  const warm = useGameWarmup();
  return (
    <Link
      {...props}
      onPointerDown={(event) => {
        warm({ id: gameId, title, image_url: image });
        onPointerDown?.(event);
      }}
      href={gameHref({ id: gameId, slug })}
      aria-label={openGameLabel(title)}
      draggable={false}
      {...(hidden && { "aria-hidden": true, tabIndex: -1 })}
      className={cn("transition-transform duration-150 press:scale-[0.97]", className)}
    />
  );
}

export function Poster({
  src,
  title,
  thumb,
  className,
  eager,
  phoneGrid,
  exactSizes,
  sizes = thumb ? "64px" : phoneGrid ? GRID_COVER_SIZES : "130px",
  gameId,
  gameSlug,
  hiddenLink,
  linkProps,
}: {
  src?: string | null;
  title: string;
  thumb?: boolean;
  className?: string;
  eager?: boolean;
  sizes?: string;
  phoneGrid?: boolean;
  exactSizes?: boolean;
  gameId?: string | null;
  gameSlug?: string | null;
  hiddenLink?: boolean;
  linkProps?: Omit<CoverLinkProps, "gameId" | "slug" | "title" | "hidden" | "className" | "children">;
}) {
  const frame = cn(
    "relative block aspect-[3/4] shrink-0 overflow-hidden bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)]",
    thumb ? "rounded-[8px]" : "rounded-[calc(var(--r-card)-4px)]",
    className,
  );
  const cover = src?.trim() ? src : null;
  const empty = !cover;
  const image = !cover ? (
    thumb ? (
      <span aria-hidden className="text-headline text-label-3">
        {title.trim().charAt(0).toUpperCase()}
      </span>
    ) : (
      <span aria-hidden className="line-clamp-4 min-w-0 max-w-full px-3 text-center text-subhead font-medium text-label-2 [overflow-wrap:anywhere]">
        {title}
      </span>
    )
  ) : (
    <GameCover src={cover} alt={`Capa de ${title}`} loading={eager ? "eager" : "lazy"} sizes={sizes} phoneGrid={phoneGrid} exactSizes={exactSizes} className="size-full object-cover" />
  );
  if (gameId)
    return (
      <CoverLink {...linkProps} gameId={gameId} slug={gameSlug} image={cover} title={title} hidden={hiddenLink} className={cn(frame, empty && "grid place-items-center")}>
        {image}
      </CoverLink>
    );
  if (empty)
    return (
      <span role="img" aria-label={`Capa de ${title} indisponível`} className={cn(frame, "grid place-items-center")}>
        {image}
      </span>
    );
  return <span className={frame}>{image}</span>;
}
