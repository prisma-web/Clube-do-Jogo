"use client";

import { useRouteLink } from "@/components/link-target";
import { ChevronLeft } from "lucide-react";
import { gamePreview, useClientSession } from "@clube-do-jogo/client";
import { GameCover } from "@/components/game-cover";
import { GameHero, overMediaButton } from "@/components/game-hero";
import { GameScene } from "@/components/game/desktop/game-scene";
import { gameGridClass, GameHeading, gamePosterClass } from "@/components/game/game-heading";
import type { LinkedGame } from "@/components/game/game-link";
import { useAppBack } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useDesktop } from "@/hooks/use-desktop";

const actionsClass = "mt-4 space-y-2.5";
const mainClass = "mt-6";

function Rest() {
  return (
    <>
      <div className={actionsClass}>
        <Skeleton className="h-11 rounded-button" />
        <Skeleton className="h-[3.75rem] rounded-card" />
      </div>
      <div className={mainClass}>
        <Skeleton className="h-[5.5rem] w-full" />
      </div>
    </>
  );
}

function DesktopSkeleton({ game }: { game?: LinkedGame }) {
  return (
    <div aria-label="Carregando o jogo" className="game-detail-page">
      <GameScene
        title={game?.title ?? <Skeleton className="h-14 w-4/5" />}
        poster={
          <div data-preview={game ? "" : undefined} className="game-scene-poster visible">
            {game ? (
              <GameCover src={game.image_url ?? undefined} alt={`Capa de ${game.title}`} loading="eager" hero className="aspect-[2/3] w-full object-cover" />
            ) : (
              <Skeleton className="aspect-[2/3] w-full rounded-none" />
            )}
          </div>
        }
        meta={game?.release_year ? <span className="tabular">{game.release_year}</span> : <Skeleton className="h-4 w-48" />}
        actions={
          <>
            <Skeleton className="h-11 w-36 rounded-button" />
            <Skeleton className="h-11 w-36 rounded-button" />
            <Skeleton className="h-11 w-36 rounded-button" />
          </>
        }
      >
        <Skeleton className="mt-4 h-[6.5rem] max-w-[37.5rem]" />
      </GameScene>
      <div className="game-columns page-wide">
        <div className="game-aside">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="-mt-5 h-[7.5rem] rounded-card" />
          <Skeleton className="h-40 rounded-card" />
        </div>
        <div className="game-main">
          <div>
            <Skeleton className="h-8 w-44" />
            <div className="game-mosaic" data-count="5">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="aspect-video w-full rounded-card first:row-span-2" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PreviewSkeleton({ game }: { game: LinkedGame }) {
  const goBack = useAppBack("/jogos");
  const { userId } = useClientSession();
  return (
    <div aria-label="Carregando o jogo" className="game-detail-page">
      <div data-preview className="visible">
        <GameHero
          title={game.title}
          cover={game.image_url}
          leading={
            <button type="button" aria-label="Voltar" onClick={goBack} className={overMediaButton}>
              <ChevronLeft aria-hidden strokeWidth={2.4} />
            </button>
          }
        />
      </div>
      <div className={gameGridClass}>
        <div data-preview className="visible contents">
          <GameHeading
            title={game.title}
            poster={
              <div className={gamePosterClass}>
                <GameCover src={game.image_url ?? undefined} alt={`Capa de ${game.title}`} loading="eager" hero className="aspect-[2/3] w-full object-cover" />
              </div>
            }
            meta={game.release_year && <span className="tabular">{game.release_year}</span>}
            status={userId && <p className="min-h-5" />}
          />
        </div>
        <Rest />
      </div>
    </div>
  );
}

export function GameSkeleton({ known }: { known?: LinkedGame | null }) {
  const { id } = useRouteLink("jogo");
  const desktop = useDesktop();
  const game = known ?? (id ? gamePreview(id) : null);
  if (game) return desktop ? <DesktopSkeleton game={game} /> : <PreviewSkeleton game={game} />;
  return (
    <>
      <div className="hidden min-[900px]:block">
        <DesktopSkeleton />
      </div>
      <div aria-label="Carregando o jogo" className="min-[900px]:hidden">
        <Skeleton className="-mx-4 -mt-3 aspect-video max-h-[calc(44*var(--svh))] w-auto rounded-none [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] sm:-mx-8" />
        <div className={gameGridClass}>
          <div className="relative -mt-16 flex items-end gap-4 sm:-mt-20">
            <Skeleton className="aspect-[2/3] w-[6.5rem] shrink-0 rounded-[calc(var(--r-card)-4px)] sm:w-32" />
            <div className="flex-1 pb-0.5">
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="mt-2 h-4 w-24" />
            </div>
          </div>
          <Rest />
        </div>
      </div>
    </>
  );
}
