"use client";

import Link from "@/components/app-link";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import type { DiaryGame } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { gameHref } from "./parts";

const FAN_MAX = 6;
const coverRadius = "rounded-[calc(var(--r-card)-4px)]";
const coverDepth = "shadow-[0_16px_30px_-12px_rgb(0_0_0/0.6),0_2px_6px_rgb(0_0_0/0.22)]";

const cardWidth: Record<number, string> = {
  1: "[--card:min(50vw,calc(1.3*var(--fan-row,20svh)))] sm:[--card:12.5rem]",
  2: "[--card:min(40vw,calc(1.1*var(--fan-row,20svh)))] sm:[--card:11.5rem]",
  3: "[--card:min(27vw,var(--fan-row,20svh))] sm:[--card:10.5rem]",
  4: "max-sm:px-[calc(50%-var(--card)-0.5rem)] max-sm:[--lean:0] [--card:min(40vw,calc(0.75*var(--fan-row,20svh)))] sm:[--card:9.75rem]",
  5: "max-sm:[--lean:0] [--card:min(27vw,calc(0.75*var(--fan-row,20svh)))] sm:[--card:8.75rem]",
  6: "max-sm:[--lean:0] [--card:min(27vw,calc(0.75*var(--fan-row,20svh)))] sm:[--card:7.5rem]",
};

const handWidth = "[--card:min(40vw,calc(1.15*var(--fan-row,20svh)))] sm:[--card:8.75rem]";

function fan(index: number, count: number) {
  const offset = index - (count - 1) / 2;
  const tilt = count === 1 ? -2 : offset * (count === 2 ? 3 : count >= 5 ? 2.2 : 2.6);
  return {
    "--tilt": tilt,
    "--drop": offset * offset * (count >= 5 ? 3 : 4),
    "--shift": index ? `min(var(--gap), calc((100% - ${count} * var(--card)) / ${count - 1}))` : undefined,
  } as React.CSSProperties;
}

const row = "flex justify-center pb-3 pt-1 [--gap:1.25rem] max-sm:flex-wrap max-sm:gap-3 sm:[--lean:0.5]";
const card =
  "relative w-[var(--card)] shrink-0 origin-bottom sm:ml-[var(--shift,0px)] [transform:translateY(calc(var(--drop)*var(--lean,1)*1px))_rotate(calc(var(--tilt)*var(--lean,1)*1deg))] transition-transform duration-200 hover:z-10 hover:[transform:translateY(-6px)] focus-within:z-10 focus-within:[transform:translateY(-6px)] motion-reduce:transition-none";

function Card({ game, titled }: { game: DiaryGame; titled: boolean }) {
  return (
    <Link href={gameHref(game.id)} className={cn("block", coverRadius)} title={game.title} aria-label={game.title} draggable={false}>
      <Poster
        src={game.image_url}
        title={game.title}
        className={cn("w-full ring-1 ring-[rgb(255_255_255/0.1)] press:scale-[0.97]", coverDepth)}
      />
      <span className={cn("mt-2 block text-center", !titled && "max-sm:sr-only")}>
        <span className="line-clamp-2 text-footnote font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-subhead">
          {game.title}
        </span>
        {game.release_year && (
          <span className="tabular mt-0.5 block text-caption text-label-2 sm:text-footnote">{game.release_year}</span>
        )}
      </span>
    </Link>
  );
}

export function FavoritesShowcase({ games }: { games: readonly DiaryGame[] }) {
  const count = games.length;
  if (!count) return null;
  if (count > FAN_MAX)
    return (
      <section aria-label="Jogos favoritos">
        <HorizontalScroller className="-mx-4 sm:mx-0" scrollerClassName={cn("pb-5 pt-3", handWidth)} fade={28}>
          <ul className="flex px-5">
            {games.map((game) => (
              <li
                key={game.id}
                className="favorite-hand-card relative w-[var(--card)] shrink-0 origin-bottom hover:z-10 focus-within:z-10 [&+&]:-ml-3 sm:[&+&]:ml-3"
              >
                <div className="transition-transform duration-200 hover:-translate-y-1.5 focus-within:-translate-y-1.5 motion-reduce:transition-none">
                  <Card game={game} titled={false} />
                </div>
              </li>
            ))}
          </ul>
        </HorizontalScroller>
      </section>
    );
  return (
    <section aria-label="Jogos favoritos">
      <ul className={cn(row, cardWidth[count])}>
        {games.map((game, index) => (
          <li key={game.id} className={card} style={fan(index, count)}>
            <Card game={game} titled={count <= 2} />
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
