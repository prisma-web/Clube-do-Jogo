"use client";

import { useState } from "react";
import { ExternalLink, Play, X } from "lucide-react";
import { trailerLabels, YOUTUBE_PLACEHOLDER_MAX_WIDTH, youtubeThumbnailUrl, youtubeVideoId, youtubeWatchUrl } from "@clube-do-jogo/domain";
import { CatalogImage } from "@/components/catalog-image";
import { FloatingTrailer } from "@/components/floating-trailer";
import { HERO_COVER_SIZES } from "@/components/game-cover";
import { cn } from "@/lib/utils";

export const overMediaButton =
  "grid size-9 place-items-center rounded-full bg-[rgb(0_0_0/0.42)] text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.55)] press:scale-[0.94] [&_svg]:size-[1.15rem]";

export const overMediaPill =
  "inline-flex h-11 items-center gap-2 rounded-full bg-[rgb(0_0_0/0.45)] px-4 text-body font-semibold text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.6)] press:scale-[0.96]";

type Stage = "backdrop" | "playing" | "unavailable";

export function useTrailerShot(trailer: string | null | undefined) {
  const [failed, setFailed] = useState<string | null>(null);
  const id = youtubeVideoId(trailer);
  const url = id ? youtubeThumbnailUrl(id) : null;
  return {
    id,
    shot: url && failed !== url ? url : null,
    guard: {
      onLoad: (event: React.SyntheticEvent<HTMLImageElement>) => {
        if (event.currentTarget.naturalWidth <= YOUTUBE_PLACEHOLDER_MAX_WIDTH) setFailed(url);
      },
      onError: () => setFailed(url),
    },
  };
}

export function sceneHue(title: string) {
  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
  return `linear-gradient(160deg,hsl(${hue} 35% 26%),hsl(${hue} 20% 10%))`;
}

export function TrailerUnavailable({ id, className }: { id: string | null; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "absolute mx-auto flex w-fit max-w-[calc(100%-2rem)] -translate-y-1/2 flex-col items-center gap-1 rounded-card bg-[rgb(0_0_0/0.55)] px-4 py-2.5 text-center text-[rgb(255_255_255)] backdrop-blur-md",
        className,
      )}
    >
      <span className="text-subhead font-semibold">{trailerLabels.unavailable}</span>
      {id && (
        <a
          href={youtubeWatchUrl(id)}
          target="_blank"
          rel="noreferrer"
          className="hit inline-flex items-center gap-1 text-subhead font-medium underline underline-offset-2"
        >
          {trailerLabels.openYoutube}
          <ExternalLink aria-hidden className="size-3.5" />
          <span className="sr-only">(abre em outra aba)</span>
        </a>
      )}
    </div>
  );
}

export function GameHero({
  title,
  cover,
  trailer,
  leading,
  trailing,
}: {
  title: string;
  cover?: string | null;
  trailer?: string | null;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const [stage, setStage] = useState<Stage>("backdrop");
  const [failed, setFailed] = useState<string | null>(null);
  const { id, shot, guard } = useTrailerShot(trailer);
  const art = cover && failed !== cover ? cover : null;

  if (stage === "playing" && trailer)
    return (
      <div className="game-hero -mx-4 -mt-3 bg-[rgb(0_0_0)] sm:-mx-8">
        <div className="mx-auto w-full max-w-[calc(52*var(--svh)*16/9)]">
          <FloatingTrailer
            src={`${trailer}&autoplay=1`}
            title={trailerLabels.title(title)}
            onUnavailable={() => setStage("unavailable")}
          />
        </div>
        <div className="flex items-start justify-between gap-2 bg-bg px-3 pb-16 pt-2 sm:px-8 sm:pb-20">
          {leading}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStage("backdrop")}
              className="hit inline-flex h-9 items-center gap-1.5 rounded-full bg-fill-3 pl-3 pr-3.5 text-subhead font-medium text-label transition-colors hover:bg-fill-2 press:scale-[0.96]"
            >
              <X aria-hidden className="size-4" />
              {trailerLabels.close}
            </button>
            {trailing}
          </div>
        </div>
      </div>
    );

  return (
    <div className="game-hero relative -mx-4 -mt-3 sm:-mx-8">
      <div
        className={cn(
          "relative isolate aspect-video max-h-[calc(44*var(--svh))] w-full overflow-hidden",
          "[mask-image:linear-gradient(to_bottom,#000_55%,transparent)]",
        )}
        style={
          shot || art
            ? undefined
            : { background: sceneHue(title) }
        }
      >
        {shot ? (
          <img
            src={shot}
            alt=""
            aria-hidden
            decoding="async"
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover"
            {...guard}
          />
        ) : art ? (
          <>
            <CatalogImage
              src={art}
              sizes={HERO_COVER_SIZES}
              alt=""
              aria-hidden
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 size-full scale-[1.08] object-cover object-[50%_28%] blur-[5px] brightness-[0.62] saturate-[1.08]"
              onError={() => setFailed(art)}
            />
            <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.35),transparent_40%)]" />
          </>
        ) : null}
      </div>
      {(leading || trailing) && (
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:px-8">
          {leading}
          {trailing}
        </div>
      )}
      {trailer && stage === "backdrop" && (
        <button
          type="button"
          onClick={() => setStage("playing")}
          className={cn(overMediaPill, "absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 pl-4 pr-5")}
        >
          <Play aria-hidden className="size-4 fill-current" />
          {trailerLabels.play}
        </button>
      )}
      {trailer && stage === "unavailable" && <TrailerUnavailable id={id} className="inset-x-4 top-[46%]" />}
    </div>
  );
}
