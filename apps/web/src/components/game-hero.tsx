"use client";

import { useState } from "react";
import { ExternalLink, Play, X } from "lucide-react";
import { FloatingTrailer } from "@/components/floating-trailer";
import { cn } from "@/lib/utils";

/** Escuro fixo sobre mídia: botões e textos sobre foto seguem legíveis em qualquer tema (HIG: material sobre conteúdo). */
export const overMediaButton =
  "grid size-9 place-items-center rounded-full bg-[rgb(0_0_0/0.42)] text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.55)] press:scale-[0.94] [&_svg]:size-[1.15rem]";

const overMediaPill =
  "inline-flex h-11 items-center gap-2 rounded-full bg-[rgb(0_0_0/0.45)] px-4 text-body font-semibold text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.6)] press:scale-[0.96]";

/** The video id of a YouTube embed or watch address. */
function videoId(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) return parsed.pathname.slice(1) || null;
    return parsed.searchParams.get("v") || parsed.pathname.split("/").filter(Boolean).pop() || null;
  } catch {
    return null;
  }
}

type Stage = "backdrop" | "playing" | "unavailable";

/**
 * "Pano de fundo": the wide band at the top of the game page ("capa" is only the vertical art).
 * - With a trailer: the video's YouTube thumbnail (served apart from the player) and "▶ Trailer";
 *   tapping it opens the player in place.
 * - Without a trailer, or when the thumbnail fails: the cover, only blurred, over the whole band.
 *   The sharp cover is right below, so it is never repeated here.
 * The player always has a way out: "Fechar trailer", and when YouTube does not answer (~6 s without
 * a message from the iframe) or reports an error, the band goes back to the backdrop with
 * "Não foi possível abrir o trailer" and a link to watch it on YouTube.
 * The band fades into the page through a mask, so it suits every theme.
 */
export function GameHero({
  title,
  cover,
  trailer,
  leading,
  trailing,
}: {
  title: string;
  cover?: string | null;
  /** Embed address (`youtubeEmbedUrl`). */
  trailer?: string | null;
  /** Corner buttons over the band: back on the left, share and more on the right. */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const [stage, setStage] = useState<Stage>("backdrop");
  const [failed, setFailed] = useState<string | null>(null);
  const id = videoId(trailer);
  const thumbnail = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  const shot = thumbnail && failed !== thumbnail ? thumbnail : null;
  const art = cover && failed !== cover ? cover : null;

  if (stage === "playing" && trailer)
    return (
      <div className="game-hero -mx-4 -mt-3 bg-[rgb(0_0_0)] sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:overflow-hidden min-[900px]:rounded-card">
        <div className="mx-auto w-full max-w-[calc(52*var(--svh)*16/9)]">
          <FloatingTrailer
            src={`${trailer}&autoplay=1`}
            title={`Trailer de ${title}`}
            onUnavailable={() => setStage("unavailable")}
          />
        </div>
        {/* Sobre o vídeo os botões cobririam os controles do player: descem para uma faixa logo abaixo. */}
        {/* The cover below rises into the band by a negative margin: the strip's bottom padding takes it,
            so it never covers these buttons. */}
        <div className="flex items-start justify-between gap-2 bg-bg px-3 pb-16 pt-2 sm:px-8 sm:pb-20 min-[900px]:px-4 min-[900px]:pb-32">
          {leading}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStage("backdrop")}
              className="hit inline-flex h-9 items-center gap-1.5 rounded-full bg-fill-3 pl-3 pr-3.5 text-subhead font-medium text-label transition-colors hover:bg-fill-2 press:scale-[0.96]"
            >
              <X aria-hidden className="size-4" />
              Fechar trailer
            </button>
            {trailing}
          </div>
        </div>
      </div>
    );

  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <div className="game-hero relative -mx-4 -mt-3 sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0">
      <div
        className={cn(
          "relative isolate aspect-video max-h-[calc(44*var(--svh))] w-full overflow-hidden min-[900px]:max-h-[calc(46*var(--svh))] min-[900px]:rounded-t-card",
          "[mask-image:linear-gradient(to_bottom,#000_55%,transparent)]",
        )}
        style={
          shot || art
            ? undefined
            : { background: `linear-gradient(160deg,hsl(${hue} 35% 26%),hsl(${hue} 20% 10%))` }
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
            // A missing video answers with a 120 × 90 placeholder instead of an error.
            onLoad={(event) => event.currentTarget.naturalWidth <= 120 && setFailed(shot)}
            onError={() => setFailed(shot)}
          />
        ) : art ? (
          <>
            {/* A soft blur, not a heavy one: the art must still read as the game's art. A heavy blur over
                a wide band looked like an image that never finished loading. The cover is cropped from its
                upper part, where box art usually has the characters, and darkened for the buttons. */}
            <img
              src={art}
              alt=""
              aria-hidden
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 size-full scale-[1.08] object-cover object-[50%_28%] blur-[5px] min-[900px]:blur-[9px] brightness-[0.62] saturate-[1.08]"
              onError={() => setFailed(art)}
            />
            <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.35),transparent_40%)]" />
          </>
        ) : null}
      </div>
      {(leading || trailing) && (
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:px-8 min-[900px]:px-4">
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
          Trailer
        </button>
      )}
      {trailer && stage === "unavailable" && (
        <div
          role="status"
          className="absolute inset-x-4 top-[46%] mx-auto flex w-fit max-w-[calc(100%-2rem)] -translate-y-1/2 flex-col items-center gap-1 rounded-card bg-[rgb(0_0_0/0.55)] px-4 py-2.5 text-center text-[rgb(255_255_255)] backdrop-blur-md"
        >
          <span className="text-subhead font-semibold">Não foi possível abrir o trailer</span>
          {id && (
            <a
              href={`https://www.youtube.com/watch?v=${id}`}
              target="_blank"
              rel="noreferrer"
              className="hit inline-flex items-center gap-1 text-subhead font-medium underline underline-offset-2"
            >
              Abrir no YouTube
              <ExternalLink aria-hidden className="size-3.5" />
              <span className="sr-only">(abre em outra aba)</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
