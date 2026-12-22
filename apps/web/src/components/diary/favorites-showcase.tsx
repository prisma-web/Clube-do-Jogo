"use client";

import { GameLink } from "@/components/game/game-link";
import { HorizontalScroller } from "@/components/ui/horizontal-scroller";
import { Poster } from "@/components/ui/poster";
import { Skeleton } from "@/components/ui/skeleton";
import type { DiaryGame } from "@clube-do-jogo/data";
import { FAVORITE_FAN_MAX, favoriteFan, favoriteFanOffset, profileLabels } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

const coverRadius = "rounded-[calc(var(--r-card)-4px)]";
const coverDepth = "shadow-[0_16px_30px_-12px_rgb(0_0_0/0.6),0_2px_6px_rgb(0_0_0/0.22)]";

const cardWidth: Record<number, string> = {
  1: "[--card:min(36vw,calc(17*var(--svh)),10rem)] sm:[--card:12.5rem] min-[900px]:[--card:14.5rem]! min-[1800px]:[--card:17.5rem]!",
  2: "[--card:min(34vw,calc(17*var(--svh)),9.5rem)] sm:[--card:11.5rem] min-[900px]:[--card:14.5rem]! min-[1800px]:[--card:17.5rem]!",
  3: "[--card:min(32.5vw,calc(17*var(--svh)),8.75rem)] sm:[--card:10.5rem] min-[900px]:[--card:14.5rem]! min-[1800px]:[--card:17.5rem]!",
};

const handWidth = "[--card:min(32.5vw,calc(17*var(--svh)),8.75rem)] sm:[--card:8.75rem] min-[900px]:[--card:var(--hand-card)]!";

function pose(index: number, count: number) {
  const { tilt, drop } = favoriteFan(favoriteFanOffset(index, count), count);
  return { "--tilt": tilt, "--drop": drop } as React.CSSProperties;
}

function fan(index: number, count: number) {
  return {
    ...pose(index, count),
    marginLeft: index ? `min(var(--gap), calc((100% - ${count} * var(--card)) / ${count - 1}))` : undefined,
  } as React.CSSProperties;
}

const row = "flex justify-center pb-2 pt-1 [--gap:0.75rem] sm:[--gap:1.25rem] min-[900px]:[--gap:-0.875rem]!";
const card =
  "relative w-[var(--card)] shrink-0 origin-bottom [transform:translateY(calc(var(--drop)*1px))_rotate(calc(var(--tilt)*1deg))] transition-transform duration-200 hover:[transform:translateY(-6px)] focus-within:[transform:translateY(-6px)] motion-reduce:transition-none";

function Card({ game, titled }: { game: DiaryGame; titled: boolean }) {
  return (
    <GameLink game={game} className={cn("block", coverRadius)} title={game.title} aria-label={game.title} draggable={false}>
      <Poster
        src={game.image_url}
        title={game.title}
        phoneGrid
        sizes="(min-width: 900px) 232px, 160px"
        className={cn("w-full min-[900px]:aspect-[2/3] ring-1 ring-[rgb(255_255_255/0.1)] press:scale-[0.97]", coverDepth)}
      />
      <span className={cn("mt-2 block text-center", !titled && "max-sm:sr-only", "min-[900px]:sr-only")}>
        <span className="line-clamp-2 text-footnote font-medium leading-tight text-label [overflow-wrap:anywhere] sm:text-subhead">
          {game.title}
        </span>
        {game.release_year && (
          <span className="tabular mt-0.5 block text-caption text-label-2 sm:text-footnote">{game.release_year}</span>
        )}
      </span>
    </GameLink>
  );
}

export function FavoritesShowcase({ games }: { games: readonly DiaryGame[] }) {
  const count = games.length;
  if (!count) return null;
  if (count > FAVORITE_FAN_MAX)
    return (
      <section aria-label={profileLabels.favorites} className="favorite-hand" style={{ "--hand": count } as React.CSSProperties}>
        <HorizontalScroller className="-mx-4 sm:mx-0" scrollerClassName={cn("pb-4 pt-1 min-[900px]:pb-10 min-[900px]:pt-6", handWidth)} fade={28}>
          <ul className="mx-auto flex w-max px-4">
            {games.map((game, index) => (
              <li
                key={game.id}
                className="favorite-hand-card relative w-[var(--card)] shrink-0 origin-bottom [&+&]:-ml-3.5"
                style={pose(index, count)}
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
    <section aria-label={profileLabels.favorites}>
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
    <div aria-busy="true" aria-label={profileLabels.loadingFavorites} className={cn(row, cardWidth[3])}>
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className={card} style={fan(index, 3)}>
          <Skeleton className={cn("aspect-[3/4] w-full min-[900px]:aspect-[2/3]", coverRadius)} />
        </div>
      ))}
    </div>
  );
}
