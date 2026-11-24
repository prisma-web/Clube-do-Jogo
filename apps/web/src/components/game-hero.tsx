"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { FloatingTrailer } from "@/components/floating-trailer";
import { cn } from "@/lib/utils";

/** Escuro fixo sobre mídia: botões e textos sobre foto seguem legíveis em qualquer tema (HIG: material sobre conteúdo). */
export const overMediaButton =
  "grid size-9 place-items-center rounded-full bg-[rgb(0_0_0/0.42)] text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.55)] press:scale-[0.94] [&_svg]:size-[1.15rem]";

/**
 * Faixa larga do topo da ficha. Mostra, nessa ordem de preferência:
 * 1. uma captura de tela (já é 16:9);
 * 2. a capa, se ela for horizontal (ocupa a faixa inteira);
 * 3. a capa vertical no centro, estendida para os lados por uma cópia desfocada dela mesma.
 * A faixa se dissolve no fundo da página por máscara, então combina com qualquer tema.
 * O trailer só carrega ao tocar em "Trailer": sem iframe parado, sem palco preto quando o vídeo não abre.
 */
export function GameHero({
  title,
  cover,
  backdrop,
  trailer,
  overlay,
}: {
  title: string;
  cover?: string | null;
  backdrop?: string | null;
  trailer?: string | null;
  /** Botões no canto (voltar, compartilhar). */
  overlay?: React.ReactNode;
}) {
  const [playing, setPlaying] = useState(false);
  const [wideCover, setWideCover] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Captura pequena esticada numa faixa larga (3DS, DS) fica serrilhada: desfocada de leve, vira pano de fundo.
  const [lowRes, setLowRes] = useState(false);
  const measureShot = (image: HTMLImageElement) => {
    const upscaled = image.naturalWidth > 0 && image.naturalWidth < image.clientWidth * 0.7;
    if (upscaled !== lowRes) setLowRes(upscaled);
  };
  const shot = backdrop && failed !== backdrop ? backdrop : null;
  const art = cover && failed !== cover ? cover : null;

  if (playing && trailer)
    return (
      <div className="game-hero -mx-4 -mt-3 bg-[rgb(0_0_0)] sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:overflow-hidden min-[900px]:rounded-card">
        <div className="mx-auto w-full max-w-[calc(52dvh*16/9)]">
          <FloatingTrailer src={`${trailer}&autoplay=1`} title={`Trailer de ${title}`} />
        </div>
        {/* Sobre o vídeo os botões cobririam os controles do player: descem para uma faixa logo abaixo. */}
        {overlay && <div className="flex items-start justify-between gap-2 bg-bg px-3 pb-1 pt-2 sm:px-8 min-[900px]:px-4">{overlay}</div>}
      </div>
    );

  const hue = [...title].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <div className="game-hero relative -mx-4 -mt-3 sm:-mx-8 min-[900px]:mx-0 min-[900px]:mt-0">
      <div
        className={cn(
          "relative isolate aspect-video max-h-[44dvh] w-full overflow-hidden min-[900px]:max-h-[46dvh] min-[900px]:rounded-t-card",
          "[mask-image:linear-gradient(to_bottom,#000_55%,transparent)]",
        )}
        style={shot || art ? undefined : { background: `linear-gradient(160deg,hsl(${hue} 35% 26%),hsl(${hue} 20% 10%))` }}
      >
        {shot ? (
          <img
            src={shot}
            alt=""
            decoding="async"
            fetchPriority="high"
            className={cn("absolute inset-0 size-full object-cover", lowRes && "scale-105 blur-[3px]")}
            ref={(node) => {
              if (node?.complete && node.naturalWidth) measureShot(node);
            }}
            onLoad={(event) => measureShot(event.currentTarget)}
            onError={() => setFailed(shot)}
          />
        ) : art ? (
          <>
            <img
              src={art}
              alt=""
              aria-hidden
              decoding="async"
              className={cn(
                "absolute inset-0 size-full object-cover",
                !wideCover && "scale-110 blur-[14px] saturate-[1.15] brightness-[0.82]",
              )}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image.naturalWidth > image.naturalHeight * 1.2) setWideCover(true);
              }}
              onError={() => setFailed(art)}
            />
            {!wideCover && (
              <img
                src={art}
                alt=""
                aria-hidden
                decoding="async"
                className="relative mx-auto h-full w-auto object-contain [mask-image:linear-gradient(to_right,transparent,#000_7%,#000_93%,transparent)]"
              />
            )}
          </>
        ) : null}
      </div>
      {overlay && (
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:px-8 min-[900px]:px-4">
          {overlay}
        </div>
      )}
      {trailer && (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="absolute left-1/2 top-[46%] inline-flex h-11 -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-[rgb(0_0_0/0.45)] pl-4 pr-5 text-body font-semibold text-[rgb(255_255_255)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-[rgb(0_0_0/0.6)] press:scale-[0.96]"
        >
          <Play aria-hidden className="size-4 fill-current" />
          Trailer
        </button>
      )}
    </div>
  );
}
