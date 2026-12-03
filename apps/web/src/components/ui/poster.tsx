import { GameCover } from "@/components/game-cover";
import { cn } from "@/lib/utils";

export function Poster({
  src,
  title,
  thumb,
  className,
  eager,
}: {
  src?: string | null;
  title: string;
  thumb?: boolean;
  className?: string;
  eager?: boolean;
}) {
  const frame = cn(
    "relative block aspect-[3/4] shrink-0 overflow-hidden bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)]",
    thumb ? "rounded-[8px]" : "rounded-[calc(var(--r-card)-4px)]",
    className,
  );
  if (!src?.trim())
    return (
      <span role="img" aria-label={`Capa de ${title} indisponível`} className={cn(frame, "grid place-items-center")}>
        {thumb ? (
          <span aria-hidden className="text-headline text-label-3">
            {title.trim().charAt(0).toUpperCase()}
          </span>
        ) : (
          <span aria-hidden className="line-clamp-4 min-w-0 max-w-full px-3 text-center text-subhead font-medium text-label-2 [overflow-wrap:anywhere]">
            {title}
          </span>
        )}
      </span>
    );
  return (
    <span className={frame}>
      <GameCover
        src={src}
        alt={`Capa de ${title}`}
        loading={eager ? "eager" : "lazy"}
        className="size-full object-cover"
      />
    </span>
  );
}

export function PosterGrid({
  className,
  layout = "shelf",
  children,
}: {
  className?: string;
  layout?: "shelf" | "browse";
  children: React.ReactNode;
}) {
  return (
    <ul
      className={cn(
        "grid gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-4 sm:gap-y-6",
        layout === "browse"
          ? "grid-cols-2 gap-y-4 min-[480px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]"
          : "grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))]",
        className,
      )}
    >
      {children}
    </ul>
  );
}
