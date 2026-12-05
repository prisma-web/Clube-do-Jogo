"use client";

import type { CSSProperties, ReactNode } from "react";
import { motion, useTransform, type MotionValue } from "motion/react";
import { Gamepad2 } from "lucide-react";
import {
  gameCardFacts,
  quickCardGenreHue,
  quickCardStyle,
  quickCardTitle,
  type QuickCardLayout,
} from "@clube-do-jogo/domain";
import type { Game } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BACK_FOIL, BACK_SWEEP, GLARE_LAYERS, enamel, foilRecipe, holoEdge, type FoilLayer } from "./foils";
import { CARD_BACK_ART, CARD_BACK_MARK } from "./card-back-art";

export type CardTilt = {
  readonly nx: MotionValue<number>;
  readonly ny: MotionValue<number>;
  readonly mag: MotionValue<number>;
};

function layerStyle(spec: FoilLayer): CSSProperties {
  return {
    background: spec.background || undefined,
    mixBlendMode: spec.blend as CSSProperties["mixBlendMode"],
    backgroundBlendMode: spec.backgroundBlend,
  };
}

function Moving({ spec, tilt, className }: { spec: FoilLayer; tilt?: CardTilt; className: string }) {
  if (!tilt) return <div aria-hidden className={cn(className, "qc-still")} style={{ ...layerStyle(spec), opacity: spec.o0 }} />;
  return <LiveLayer spec={spec} tilt={tilt} className={className} />;
}

function LiveLayer({ spec, tilt, className }: { spec: FoilLayer; tilt: CardTilt; className: string }) {
  const x = useTransform(tilt.nx, (v) => `${(spec.mx * v).toFixed(2)}%`);
  const y = useTransform(tilt.ny, (v) => `${(spec.my * v).toFixed(2)}%`);
  const opacity = useTransform(tilt.mag, (m) => spec.o0 + (spec.o1 - spec.o0) * m);
  return (
    <motion.div
      aria-hidden
      className={className}
      style={{
        ...layerStyle(spec),
        x,
        y,
        opacity,
      }}
    />
  );
}

function Shell({ edge, edgeBoost, tilt, className, children }: {
  edge: string;
  edgeBoost?: boolean;
  tilt?: CardTilt;
  className?: string;
  children: ReactNode;
}) {
  const ring = edgeBoost ? { mx: -40, my: -30, o0: 1, o1: 1 } : { mx: -30, my: -22, o0: 0.85, o1: 1 };
  return (
    <div className={cn("qc", className)}>
      <div className="qc-ring" aria-hidden>
        <Moving spec={{ blend: "normal", background: edge, ...ring }} tilt={tilt} className="qc-layer" />
      </div>
      {children}
    </div>
  );
}

function Glare({ tilt }: { tilt?: CardTilt }) {
  return GLARE_LAYERS.map((spec) => <Moving key={spec.className} spec={spec} tilt={tilt} className={cn("qc-fx", spec.className)} />);
}

type CardGame = Pick<Game, "id" | "title" | "genres" | "platforms" | "release_year" | "duration_hours">;

export function QuickCardFront({
  game,
  cover,
  layout,
  ratio,
  tilt,
}: {
  game: CardGame;
  cover: string | null;
  layout: QuickCardLayout;
  ratio: number | null;
  tilt?: CardTilt;
}) {
  const { seed, foil: foilKind, hue } = quickCardStyle(game.id);
  const foil = foilRecipe(foilKind, seed);
  const facts = gameCardFacts(game);
  const title = quickCardTitle(game.title);
  const gem = enamel(hue, Boolean(foil.gold));
  const top = (
    <header className="qc-top">
      <h3 className={cn("qc-title qc-l", `qc-t-${title.size}`)}>{title.text}</h3>
      {facts.year ? (
        <div className="qc-gem" style={{ "--enamel-hi": gem.hi, "--enamel-lo": gem.lo } as CSSProperties}>
          <span className="qc-gem-shine" />
          <span className="qc-gem-val qc-l">{facts.year}</span>
        </div>
      ) : null}
    </header>
  );
  const hours = facts.hours ? Math.max(1, Math.round(facts.hours)) : null;
  const bottom =
    facts.genres.length > 0 || facts.platforms.length > 0 || hours ? (
      <footer className="qc-bottom">
        {facts.genres.length > 0 && (
          <ul className="qc-genres" aria-label="Gêneros">
            {facts.genres.map((genre) => (
              <li key={genre} className="qc-genre" style={{ "--h": quickCardGenreHue(genre) } as CSSProperties}>
                <span>{genre}</span>
              </li>
            ))}
          </ul>
        )}
        {facts.platforms.length > 0 && (
          <div className="qc-consoles" aria-label="Plataformas">
            <ul>
              <li className="qc-pad">
                <Gamepad2 aria-hidden strokeWidth={2.2} />
              </li>
              {facts.platforms.map((platform, index) => (
                <li key={platform} className={cn("qc-l", index > 0 && "qc-sep")}>
                  {platform}
                  {facts.morePlatforms > 0 && index === facts.platforms.length - 1 && <span className="qc-more">+{facts.morePlatforms}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {hours && <p className="qc-hours qc-l">{hours} h</p>}
      </footer>
    ) : (
      <span />
    );
  const art = foil.art.map((spec, index) => (
    <Moving key={`art${index}`} spec={spec} tilt={tilt} className={cn("qc-fx", index === 0 && "qc-hot")} />
  ));
  const frame =
    foil.frame && layout === "full" ? (
      <>
        {foil.frame.map((spec, index) => (
          <div key={`band${index}`} aria-hidden className={cn("qc-band", index === 0 && "qc-hot")} style={{ mixBlendMode: spec.blend as CSSProperties["mixBlendMode"] }}>
            <Moving spec={{ ...spec, blend: "normal" }} tilt={tilt} className="qc-layer" />
          </div>
        ))}
        <div aria-hidden className="qc-bandline" />
      </>
    ) : foil.frame ? (
      foil.frame.map((spec, index) => <Moving key={`under${index}`} spec={spec} tilt={tilt} className={cn("qc-fx qc-under", index === 0 && "qc-hot")} />)
    ) : null;

  let face: ReactNode;
  if (!cover) {
    face = (
      <>
        <div aria-hidden className="qc-blank" style={{ "--h": hue } as CSSProperties}>
          {game.title.trim().charAt(0).toUpperCase()}
        </div>
        <div aria-hidden className="qc-shade" />
        {art}
        {frame}
        <div className="qc-content">
          {top}
          {bottom}
        </div>
      </>
    );
  } else if (layout === "full") {
    face = (
      <>
        <img className="qc-cover" src={cover} alt="" draggable={false} decoding="async" />
        <div aria-hidden className="qc-shade" />
        {art}
        {frame}
        <div className="qc-content">
          {top}
          {bottom}
        </div>
      </>
    );
  } else {
    face = (
      <>
        <img className="qc-backdrop" src={cover} alt="" draggable={false} decoding="async" />
        <div aria-hidden className="qc-dim" />
        {art}
        {frame}
        <div className="qc-content">
          {top}
          <div className="qc-stage">
            <div className={cn("qc-window", layout === "bleed" ? "qc-bleed" : "qc-framed")} style={{ "--r": ratio ?? 1 } as CSSProperties}>
              <img className="qc-art" src={cover} alt="" draggable={false} decoding="async" />
              <img className="qc-reflect" src={cover} alt="" draggable={false} decoding="async" />
            </div>
          </div>
          {bottom}
        </div>
      </>
    );
  }

  return (
    <Shell edge={foil.edge ?? holoEdge(hue, 115 + ((seed >>> 7) % 40))} edgeBoost={foil.edgeBoost} tilt={tilt} className={cn(foil.gold && "qc-gold")}>
      <div className="qc-face" data-layout={layout} data-foil={foilKind}>
        {face}
        <Glare tilt={tilt} />
        <div aria-hidden className="qc-rim" />
      </div>
    </Shell>
  );
}

export function QuickCardBack({ tilt }: { tilt?: CardTilt }) {
  return (
    <Shell edge={holoEdge(250, 125)} tilt={tilt}>
      <div className="qc-face qc-back" aria-hidden>
        <div className="qc-back-art" style={{ backgroundImage: CARD_BACK_ART }} />
        <div className="qc-back-halo" />
        <div className="qc-back-frame" />
        {BACK_FOIL.map((spec, index) => (
          <Moving key={index} spec={spec} tilt={tilt} className={cn("qc-fx", index === 0 && "qc-hot")} />
        ))}
        <div className="qc-back-mark" style={{ backgroundImage: CARD_BACK_MARK }} />
        <div className="qc-back-word">
          <i />
          CLUBE DO JOGO
          <i />
        </div>
        <div className="qc-back-dots">
          <b style={{ color: "#9b87ff" }} />
          <b style={{ color: "#23aaa1" }} />
          <b style={{ color: "#fa6b5d" }} />
          <b style={{ color: "#fbb23f" }} />
        </div>
        <Moving spec={BACK_SWEEP} tilt={tilt} className="qc-fx qc-sweep" />
        <Glare tilt={tilt} />
        <div className="qc-rim" />
      </div>
    </Shell>
  );
}
