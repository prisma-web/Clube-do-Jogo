"use client";

import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { motion, useTransform, type MotionValue } from "motion/react";
import { Gamepad2 } from "lucide-react";
import {
  gameCardFacts,
  QUICK_CARD_BACK_DOTS,
  quickCardGenreHue,
  quickCardStyle,
  quickCardTitle,
  type QuickCardLayout,
} from "@clube-do-jogo/domain";
import type { Game } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BACK_EDGE, BACK_FOIL, BACK_SWEEP, enamel, foilRecipe, foilSheen, type FoilLayer } from "./foils";
import { CARD_BACK_ART, CARD_BACK_MARK } from "./card-back-art";

export type CardTilt = {
  readonly nx: MotionValue<number>;
  readonly ny: MotionValue<number>;
  readonly mag: MotionValue<number>;
};

function Still({ spec, className }: { spec: FoilLayer; className: string }) {
  return (
    <div
      aria-hidden
      className={className}
      style={{
        background: spec.background || undefined,
        mixBlendMode: spec.blend as CSSProperties["mixBlendMode"],
        backgroundBlendMode: spec.backgroundBlend,
        opacity: spec.o0,
      }}
    />
  );
}

const SHEEN = { mx: 18, my: 14, rest: 0.14 } as const;

function Sheen({ background, tilt }: { background: string; tilt: CardTilt }) {
  const x = useTransform(tilt.nx, (v) => `${(SHEEN.mx * v).toFixed(2)}%`);
  const y = useTransform(tilt.ny, (v) => `${(SHEEN.my * v).toFixed(2)}%`);
  const opacity = useTransform(tilt.mag, (m) => SHEEN.rest + (1 - SHEEN.rest) * m);
  return <motion.div aria-hidden className="qc-sheen" style={{ background, x, y, opacity }} />;
}

function Shell({ edge, className, children }: { edge: FoilLayer; className?: string; children: ReactNode }) {
  return (
    <div className={cn("qc", className)}>
      <div className="qc-ring" aria-hidden>
        <Still spec={edge} className="qc-layer" />
      </div>
      {children}
    </div>
  );
}

type CardGame = Pick<Game, "id" | "title" | "genres" | "platforms" | "release_year" | "duration_hours">;

export const QuickCardFront = memo(function QuickCardFront({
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
  const { foil, foilKind, hue, sheen } = useMemo(() => {
    const style = quickCardStyle(game.id);
    return {
      foil: foilRecipe(style.foil, style.seed),
      foilKind: style.foil,
      hue: style.hue,
      sheen: foilSheen(style.foil, style.seed),
    };
  }, [game.id]);
  const facts = gameCardFacts(game);
  const title = quickCardTitle(game.title);
  const gem = enamel(hue, foil.gold);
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
    <Still key={`art${index}`} spec={spec} className={cn("qc-fx", index === 0 && "qc-hot")} />
  ));
  const frame =
    foil.frame && layout === "full" ? (
      <>
        {foil.frame.map((spec, index) => (
          <div key={`band${index}`} aria-hidden className={cn("qc-band", index === 0 && "qc-hot")} style={{ mixBlendMode: spec.blend as CSSProperties["mixBlendMode"] }}>
            <Still spec={{ ...spec, blend: "normal" }} className="qc-layer" />
          </div>
        ))}
        <div aria-hidden className="qc-bandline" />
      </>
    ) : foil.frame ? (
      foil.frame.map((spec, index) => <Still key={`under${index}`} spec={spec} className={cn("qc-fx qc-under", index === 0 && "qc-hot")} />)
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
    <Shell edge={foil.edge} className={cn(foil.gold && "qc-gold")}>
      <div className="qc-face" data-layout={layout} data-foil={foilKind}>
        {face}
        {tilt && <Sheen background={sheen} tilt={tilt} />}
        <div aria-hidden className="qc-rim" />
      </div>
    </Shell>
  );
});

export function QuickCardBack() {
  return (
    <Shell edge={BACK_EDGE}>
      <div className="qc-face qc-back" aria-hidden>
        <div className="qc-back-art" style={{ backgroundImage: CARD_BACK_ART }} />
        <div className="qc-back-halo" />
        <div className="qc-back-frame" />
        {BACK_FOIL.map((spec, index) => (
          <Still key={index} spec={spec} className={cn("qc-fx", index === 0 && "qc-hot")} />
        ))}
        <div className="qc-back-mark" style={{ backgroundImage: CARD_BACK_MARK }} />
        <div className="qc-back-word">
          <i />
          CLUBE DO JOGO
          <i />
        </div>
        <div className="qc-back-dots">
          {QUICK_CARD_BACK_DOTS.map((color) => (
            <b key={color} style={{ color }} />
          ))}
        </div>
        <Still spec={BACK_SWEEP} className="qc-fx qc-sweep" />
        <div className="qc-rim" />
      </div>
    </Shell>
  );
}
