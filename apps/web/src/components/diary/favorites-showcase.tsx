"use client";

import { FAVORITE_SLOTS } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import type { FavoriteEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { gameHref } from "./parts";

const coverRadius = "rounded-[calc(var(--r-card)-4px)]";
const coverDepth = "shadow-[0_16px_30px_-12px_rgb(0_0_0/0.6),0_2px_6px_rgb(0_0_0/0.22)]";

const cardWidth: Record<number, string> = {
  1: "[--card:min(36vw,calc(16*var(--svh)),10rem)] sm:[--card:12.5rem]",
  2: "[--card:min(34vw,calc(16*var(--svh)),9.5rem)] sm:[--card:11.5rem]",
  3: "[--card:min(31vw,calc(16.5*var(--svh)),8.75rem)] sm:[--card:10.5rem]",
  4: "[--card:min(27vw,calc(16.5*var(--svh)),8rem)] sm:[--card:9.75rem]",
  5: "[--card:min(24vw,calc(16.5*var(--svh)),7.25rem)] sm:[--card:8.75rem]",
};

function fan(index: number, count: number) {
  const offset = index - (count - 1) / 2;
  const tilt = count === 1 ? -2 : offset * (count === 2 ? 3 : count === 5 ? 2.2 : 2.6);
  return {
    "--tilt": tilt,
    "--drop": offset * offset * (count === 5 ? 3 : 4),
    marginLeft: index ? `min(var(--gap), calc((100% - ${count} * var(--card)) / ${count - 1}))` : undefined,
  } as React.CSSProperties;
}

const row = "flex justify-center px-1.5 pb-3 pt-1 [--gap:0.75rem] [--lean:1] sm:px-0 sm:[--gap:1.25rem] sm:[--lean:0.5]";
const card =
  "relative w-[var(--card)] shrink-0 origin-bottom [transform:translateY(calc(var(--drop)*var(--lean)*1px))_rotate(calc(var(--tilt)*var(--lean)*1deg))] transition-transform duration-200 hover:z-10 hover:[transform:translateY(-6px)] focus-within:z-10 focus-within:[transform:translateY(-6px)] motion-reduce:transition-none";

export function FavoritesShowcase({ entries }: { entries: readonly FavoriteEntry[] }) {
  const shown = entries.slice(0, FAVORITE_SLOTS);
  const count = shown.length;
  if (!count) return null;
  const titled = count <= 2;
  return (
    <section aria-label="Jogos favoritos">
      <ul className={cn(row, cardWidth[count])}>
        {shown.map((entry, index) => (
          <li key={entry.game.id} className={card} style={fan(index, count)}>
            <Link
              href={gameHref(entry.game.id)}
              className={cn("block", coverRadius)}
              title={entry.game.title}
              aria-label={entry.game.title}
            >
              <Poster
                src={entry.game.image_url}
                title={entry.game.title}
                className={cn("w-full ring-1 ring-[rgb(255_255_255/0.1)] press:scale-[0.97]", coverDepth)}
              />
              <span className={cn("mt-2 block text-center", !titled && "max-sm:sr-only")}>
                <span className="line-clamp-2 text-footnote font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-subhead">
                  {entry.game.title}
                </span>
                {entry.game.release_year && (
                  <span className="tabular mt-0.5 block text-caption text-label-2 sm:text-footnote">
                    {entry.game.release_year}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FavoritesShowcaseSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando favoritos" className={cn(row, cardWidth[4])}>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className={card} style={fan(index, 4)}>
          <Skeleton className={cn("aspect-[3/4] w-full", coverRadius)} />
        </div>
      ))}
    </div>
  );
}
