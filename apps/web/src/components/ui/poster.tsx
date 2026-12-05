import { openGameLabel } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { GameCover } from "@/components/game-cover";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";

export function Poster({
  src,
  title,
  thumb,
  className,
  eager,
  gameId,
  hiddenLink,
}: {
  src?: string | null;
  title: string;
  thumb?: boolean;
  className?: string;
  eager?: boolean;
  gameId?: string | null;
  hiddenLink?: boolean;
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
    <GameCover src={cover} alt={`Capa de ${title}`} loading={eager ? "eager" : "lazy"} className="size-full object-cover" />
  );
  if (gameId)
    return (
      <Link
        href={gameHref(gameId)}
        aria-label={openGameLabel(title)}
        draggable={false}
        {...(hiddenLink && { "aria-hidden": true, tabIndex: -1 })}
        className={cn(frame, empty && "grid place-items-center", "transition-transform duration-150 press:scale-[0.97]")}
      >
        {image}
      </Link>
    );
  if (empty)
    return (
      <span role="img" aria-label={`Capa de ${title} indisponível`} className={cn(frame, "grid place-items-center")}>
        {image}
      </span>
    );
  return <span className={frame}>{image}</span>;
}
