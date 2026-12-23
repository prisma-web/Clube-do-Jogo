"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { CatalogImage } from "@/components/catalog-image";
import { HERO_COVER_SIZES } from "@/components/game-cover";
import { useTrailerShot, sceneHue } from "@/components/game-hero";
import { useAppBack } from "@/components/ui/page";

function SceneArt({ title, image, trailer, cover }: { title: string; image?: string; trailer?: string | null; cover?: string | null }) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const { shot, guard } = useTrailerShot(trailer);
  const usable = (url?: string | null) => (url && url !== "/game-placeholder.svg" && !failed.includes(url) ? url : null);
  const scene = usable(image);
  const art = usable(cover);
  const fail = (url: string) => () => setFailed((urls) => [...urls, url]);
  if (scene) return <img key={scene} src={scene} alt="" decoding="async" fetchPriority="high" onError={fail(scene)} />;
  if (shot) return <img key={shot} src={shot} alt="" decoding="async" fetchPriority="high" {...guard} />;
  if (art) return <CatalogImage key={art} src={art} sizes={HERO_COVER_SIZES} alt="" decoding="async" fetchPriority="high" data-cover-scene onError={fail(art)} />;
  return <span className="absolute inset-0" style={{ background: sceneHue(title) }} />;
}

export function GameScene({
  art,
  poster,
  title,
  meta,
  children,
  actions,
}: {
  art?: { image?: string; trailer?: string | null; cover?: string | null };
  poster: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const goBack = useAppBack("/jogos");
  return (
    <header className="game-scene page-bleed">
      <div aria-hidden className="game-scene-layer">
        {art && <span className="game-scene-art">{typeof title === "string" && <SceneArt title={title} {...art} />}</span>}
        <span className="game-scene-veil" />
      </div>
      <div className="game-scene-inner">
        <button type="button" aria-label="Voltar" title="Voltar" onClick={goBack} className="game-scene-back scene-glass grid size-9 place-items-center rounded-full transition-colors press:scale-[0.94]">
          <ChevronLeft aria-hidden className="size-[1.15rem]" strokeWidth={2.4} />
        </button>
        {poster}
        <div className="game-scene-text">
          <h1 className="font-display">{title}</h1>
          {meta && <div className="game-scene-meta">{meta}</div>}
          {children}
          {actions && <div className="mt-6 flex flex-wrap items-center gap-2.5">{actions}</div>}
        </div>
      </div>
    </header>
  );
}
