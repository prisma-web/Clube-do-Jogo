"use client";

import { useEffect, useRef } from "react";
import { Play, X } from "lucide-react";
import { gamePageLabels, trailerLabels } from "@clube-do-jogo/domain";
import { CatalogImage } from "@/components/catalog-image";
import { FloatingTrailer } from "@/components/floating-trailer";
import { GalleryImageButton, useGameGallery } from "@/components/game-gallery";
import { overMediaPill, TrailerUnavailable, useTrailerShot } from "@/components/game-hero";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/page";
import { revealElement } from "@/lib/scroll-restoration";
import { cn } from "@/lib/utils";

export type TrailerStage = "idle" | "playing" | "unavailable";

const MOSAIC = 5;

function Player({ title, trailer, onStage }: { title: string; trailer: string; onStage: (stage: TrailerStage) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => revealElement(ref.current, "center"), []);
  return (
    <div ref={ref} className="game-player">
      <FloatingTrailer src={`${trailer}&autoplay=1`} title={trailerLabels.title(title)} onUnavailable={() => onStage("unavailable")} />
    </div>
  );
}

export function GameMedia({
  gameId,
  slug,
  title,
  images,
  trailer,
  cover,
  stage,
  onStage,
}: {
  gameId: string;
  slug?: string | null;
  title: string;
  images: string[];
  trailer: string | null;
  cover?: string | null;
  stage: TrailerStage;
  onStage: (stage: TrailerStage) => void;
}) {
  const { show, avatarButton, dialogs } = useGameGallery({ gameId, slug, title, images });
  const { id, shot, guard } = useTrailerShot(trailer);
  if (!trailer && !images.length) return null;
  const playing = stage === "playing" && trailer !== null;
  const tiles = images.slice(0, playing ? MOSAIC - 1 : trailer ? MOSAIC - 1 : MOSAIC);
  const still = shot ?? images[tiles.length] ?? images[0] ?? cover;
  return (
    <section>
      <SectionHeader
        title={trailer ? gamePageLabels.media : gamePageLabels.images}
        action={
          <div className="flex shrink-0 items-center gap-1">
            {playing && (
              <Button variant="plain" size="sm" onClick={() => onStage("idle")}>
                <X aria-hidden />
                {trailerLabels.close}
              </Button>
            )}
            {images.length > 1 && (
              <Button variant="plain" size="sm" className="-mr-3.5" onClick={() => show(0)}>
                {gamePageLabels.allImages}
              </Button>
            )}
          </div>
        }
      />
      {playing && <Player title={title} trailer={trailer} onStage={onStage} />}
      {(!playing || tiles.length > 0) && (
        <ul className={cn("game-mosaic", playing && "game-mosaic-strip")} data-count={tiles.length + (trailer && !playing ? 1 : 0)}>
          {trailer && !playing && (
            <li>
              {still && <CatalogImage src={still} sizes="50vw" alt="" aria-hidden decoding="async" className="absolute inset-0 size-full object-cover" {...(still === shot ? guard : {})} />}
              {stage === "unavailable" ? (
                <TrailerUnavailable id={id} className="inset-x-4 top-1/2" />
              ) : (
                <button type="button" onClick={() => onStage("playing")} className="absolute inset-0 grid place-items-center rounded-[inherit] focus-visible:outline-offset-[-3px]">
                  <span className={cn(overMediaPill, "pl-4 pr-5")}>
                    <Play aria-hidden className="size-4 fill-current" />
                    {trailerLabels.play}
                  </span>
                </button>
              )}
            </li>
          )}
          {tiles.map((url, index) => (
            <li key={url} className="group">
              <GalleryImageButton index={index} title={title} url={url} sizes={index === 0 && !trailer ? "50vw" : "25vw"} onShow={show} />
              {avatarButton(url)}
            </li>
          ))}
        </ul>
      )}
      {dialogs}
    </section>
  );
}
