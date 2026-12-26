"use client";

import { useState } from "react";
import {
  firstSentence,
  gameScene,
  genreLabels,
  homeSectionLinks,
  homeSectionTitles,
  type HomeHighlight,
  type HomeSceneGame,
  type HomeShelfEntry,
} from "@clube-do-jogo/domain";
import { GameLink, type LinkedGame } from "@/components/game/game-link";
import { CoverTint, EdgeCover } from "@/components/ui/cover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SectionTitle } from "./shelves";

function SceneHero({ game, label }: { game: HomeSceneGame; label: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const found = gameScene(game);
  const scene = found === broken ? null : found;
  const line = firstSentence(game.description);
  return (
    <div className="dh-ring grid rounded-[min(22px,calc(var(--r-card)+4px))]">
      <GameLink game={game} className="dh-hero">
        {scene ? (
          <img src={scene} alt="" fetchPriority="high" decoding="async" onError={() => setBroken(scene)} />
        ) : (
          <>
            <CoverTint src={game.image_url} sizes="240px" />
            <EdgeCover game={game} eager sizes="240px" className="absolute bottom-8 right-8 top-8 z-[2] aspect-[2/3] rounded-[12px] shadow-[0_18px_44px_rgb(0_0_0/0.6)]" />
          </>
        )}
        <span className={cn("scene-text relative z-[2] block p-[1.875rem]", !scene && "max-w-[60%]")}>
          <span className="scene-glass no-scene-shadow inline-block rounded-full px-3 py-1 text-footnote font-semibold">{label}</span>
          <span className="font-display mt-3 line-clamp-2 text-[2.5rem] font-bold leading-[1.06] tracking-[-0.025em] [overflow-wrap:anywhere]">{game.title}</span>
          {line && <span className="mt-2 line-clamp-2 max-w-[62ch] text-callout text-white/90">{line}</span>}
        </span>
      </GameLink>
    </div>
  );
}

function RankRow({ game, rank, detail }: { game: LinkedGame; rank?: number; detail: string }) {
  return (
    <li>
      <GameLink game={game} className="-mx-2 flex items-center gap-3 rounded-control px-2 py-[7px] transition-colors hover:bg-fill-4">
        {rank && (
          <span className="tabular w-4 shrink-0 text-center text-headline text-label-2">
            <span className="sr-only">Posição </span>
            {rank}
          </span>
        )}
        <EdgeCover game={{ ...game, image_url: game.image_url ?? null }} sizes="44px" className="aspect-[2/3] w-[2.75rem] rounded-[7px]" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-subhead font-semibold leading-snug text-label [overflow-wrap:anywhere]">{game.title}</span>
          <span className="mt-0.5 block truncate text-footnote text-label-2">{detail}</span>
        </span>
      </GameLink>
    </li>
  );
}

export function Highlight({ highlight, announced }: { highlight: HomeHighlight; announced: readonly HomeShelfEntry[] }) {
  const { game, trending, ranked } = highlight;
  const side = ranked.length > 0 || announced.length > 0;
  if (!game && !side) return null;
  return (
    <div className={cn("grid gap-8", game && side && "grid-cols-[minmax(0,1fr)_17rem] min-[1360px]:grid-cols-[minmax(0,1fr)_20rem]")}>
      {game && <SceneHero key={game.id} game={game} label={trending ? homeSectionTitles.trendingNow : homeSectionTitles.highlight} />}
      {side && (
        <section aria-label={ranked.length ? homeSectionTitles.trending : homeSectionTitles.announced} className="flex min-w-0 flex-col">
          {ranked.length ? (
            <>
              <SectionTitle title={homeSectionTitles.trending} className="mb-1.5" />
              <ol start={ranked[0].rank} className={cn("flex flex-1 flex-col", ranked.length >= 4 && "justify-between")}>
                {ranked.map(({ game: item, genres, rank }) => (
                  <RankRow key={item.id} game={item} rank={rank} detail={[item.release_year, genreLabels(genres)[0]].filter(Boolean).join(" · ")} />
                ))}
              </ol>
            </>
          ) : (
            <>
              <SectionTitle title={homeSectionTitles.announced} href={homeSectionLinks.announced} className="mb-1.5" />
              <ul className="flex flex-1 flex-col justify-between">
                {announced.map(({ key, game: item, meta }) => (
                  <RankRow key={key} game={item} detail={meta ?? String(item.release_year ?? "")} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function HighlightSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_17rem] gap-8 min-[1360px]:grid-cols-[minmax(0,1fr)_20rem]">
      <Skeleton className="min-h-[26.25rem] rounded-[22px] min-[1800px]:min-h-[32rem]" />
      <div className="space-y-4">
        <Skeleton className="h-6 w-24" />
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="aspect-[2/3] w-[2.75rem]" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
