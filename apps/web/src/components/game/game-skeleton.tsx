"use client";

import { ChevronLeft } from "lucide-react";
import { useParams } from "next/navigation";
import { gamePreview, useClientSession } from "@clube-do-jogo/client";
import { GameCover } from "@/components/game-cover";
import { GameHero, overMediaButton } from "@/components/game-hero";
import { gameGridClass, GameHeading, gamePosterClass } from "@/components/game/game-heading";
import type { LinkedGame } from "@/components/game/game-link";
import { useAppBack } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";

const actionsClass = "mt-4 space-y-2.5 min-[900px]:self-start min-[900px]:[grid-area:actions]";
const mainClass = "mt-6 min-[900px]:mt-4 min-[900px]:[grid-area:main]";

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
  const { id } = useParams<{ id: string }>();
  const game = known ?? gamePreview(id);
  if (game) return <PreviewSkeleton game={game} />;
  return (
    <div aria-label="Carregando o jogo">
      <Skeleton className="-mx-4 -mt-3 aspect-video max-h-[calc(44*var(--svh))] w-auto rounded-none [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:max-h-[calc(46*var(--svh))] min-[900px]:rounded-t-card" />
      <div className={gameGridClass}>
        <div className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
          <Skeleton className="aspect-[2/3] w-[6.5rem] shrink-0 rounded-[calc(var(--r-card)-4px)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]" />
          <div className="flex-1 pb-0.5 min-[900px]:self-end min-[900px]:[grid-area:title]">
            <Skeleton className="h-7 w-4/5 min-[900px]:h-9" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
        </div>
        <Rest />
      </div>
    </div>
  );
}
