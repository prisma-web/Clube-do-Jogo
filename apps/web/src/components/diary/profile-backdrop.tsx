"use client";

import {
  BACKDROP_BASE_SCALE,
  BACKDROP_GAPS_BLUR,
  BACKDROP_GAPS_DIM,
  COVER_CURVE,
  DEFAULT_COVER_LOOK,
  DEFAULT_FRAMING,
  backdropLeans,
  backdropLeavesGaps,
  backdropToneColor,
  coverCssFilter,
  coverGrade,
  coverPalette,
  type BackdropFraming,
  type CoverLook,
  type CoverPalette,
} from "@clube-do-jogo/domain";
import { useState } from "react";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const ofAvatar = (share: number) => `calc(var(--avatar) * ${share})`;
const DISSOLVE_LAYERS = [
  `linear-gradient(to top, transparent, #000 ${ofAvatar(COVER_CURVE.side)})`,
  `radial-gradient(${ofAvatar(COVER_CURVE.radiusX)} ${ofAvatar(COVER_CURVE.radiusY)} at 50% 100%, transparent ${COVER_CURVE.clear * 100}%, #000 100%)`,
].join(", ");
const DISSOLVE: React.CSSProperties = {
  maskImage: DISSOLVE_LAYERS,
  maskComposite: "intersect",
  WebkitMaskImage: DISSOLVE_LAYERS,
  WebkitMaskComposite: "source-in",
};

export const PORTRAIT_SIZE = "[--avatar:5.5rem] sm:[--avatar:7rem] min-[900px]:[--avatar:11rem]!";
export const BACKDROP_CUT = "[--cut:3rem] sm:[--cut:5rem] min-[900px]:[--cut:7rem]!";
export const BACKDROP_OVERHANG = `${PORTRAIT_SIZE} h-[calc(100%+var(--avatar)*0.64)]`;
export const IDENTITY_IN_BACKDROP = `${PORTRAIT_SIZE} top-[calc(100%-var(--avatar)*1.14)]`;
export const IDENTITY_OVER_BAND = "-mt-11 sm:-mt-14 min-[900px]:-mt-[5.5rem]!";

const at = (center: number, lean: number, sign: 1 | -1, extra = "0px") =>
  `calc(${center}% + ${sign * lean} * var(--cut) + ${extra})`;

function imagePlacement(framing: BackdropFraming): React.CSSProperties {
  const focus = `${framing.x * 100}% ${framing.y * 100}%`;
  return { objectPosition: focus, transformOrigin: focus, transform: `scale(${(BACKDROP_BASE_SCALE * framing.zoom).toFixed(3)})` };
}

function wholeCoverPlacement(framing: BackdropFraming, ratio: number): React.CSSProperties {
  const scaled = `max(100cqw, 100cqh * ${ratio}) * ${BACKDROP_BASE_SCALE * framing.zoom}`;
  const width = `max(${scaled}, min(100cqw - 4 * var(--cut), 100cqh * ${ratio}))`;
  return {
    width: `calc(${width})`,
    aspectRatio: String(ratio),
    left: `calc((100cqw - ${width}) * ${framing.x})`,
    top: `calc((100cqh - ${width} / ${ratio}) * ${framing.y})`,
  };
}

function WholeCover({ url, framing, filter }: { url: string; framing: BackdropFraming; filter: string }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const measure = (image: HTMLImageElement | null) => {
    if (image?.naturalWidth && image.naturalHeight) setRatio(image.naturalWidth / image.naturalHeight);
  };
  return (
    <img
      ref={measure}
      src={url}
      alt=""
      loading="eager"
      fetchPriority="high"
      decoding="async"
      onLoad={(event) => measure(event.currentTarget)}
      className={cn(
        "absolute max-w-none shadow-[0_0_28px_rgb(0_0_0/0.7)] transition-opacity duration-300 motion-reduce:transition-none",
        ratio === null && "opacity-0",
      )}
      style={{ filter, ...(ratio === null ? undefined : wholeCoverPlacement(framing, ratio)) }}
    />
  );
}

const BLANK_SHADES = [0.5, 0.82, 0.62, 1, 0.55];

function BlankCover({ color, shade }: { color: string; shade: number }) {
  const tint = (amount: number) => `color-mix(in oklab, ${color} ${Math.round(amount * shade)}%, hsl(198 20% 9%))`;
  return <span className="absolute inset-0" style={{ background: `linear-gradient(160deg, ${tint(95)}, ${tint(38)} 85%)` }} />;
}

export interface BackdropPanel {
  id?: string;
  url: string;
  framing?: BackdropFraming;
  look?: CoverLook;
  light?: number | null;
}

export function ProfileBackdrop({
  panels,
  seed,
  cuts,
  whole = DEFAULT_COVER_LOOK,
  palette = coverPalette(null),
  className,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  cuts?: readonly number[] | null;
  whole?: CoverLook;
  palette?: CoverPalette;
  className?: string;
}) {
  const covers = panels.map((panel) => panel.url);
  const tones = useCoverTones(covers);
  const blank = coverGrade(whole, null, palette.accent).tone;
  const blankColor = blank ? backdropToneColor(blank, palette.accent) : "hsl(0 0% 50%)";
  const slots: ReadonlyArray<Partial<BackdropPanel>> = panels.length ? panels : BLANK_SHADES.map(() => ({}));
  const count = slots.length;
  const leans = backdropLeans(count, seed, cuts);
  const width = 100 / count;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute isolate overflow-hidden",
        BACKDROP_CUT,
        PORTRAIT_SIZE,
        className,
      )}
      style={{ ...DISSOLVE, colorScheme: palette.dark ? "dark" : "light" }}
    >
      {slots.map(({ id, url, framing = DEFAULT_FRAMING, look = whole, light }, index) => {
        const sample = tones[index];
        const grade = coverGrade(look, light ?? sample?.luminance ?? null, palette.accent);
        const filter = coverCssFilter(grade);
        const gaps = backdropLeavesGaps(framing.zoom);
        const left = leans[index - 1];
        const right = leans[index];
        const polygon = [
          left === undefined ? "0 0" : `${at(index * width, left, 1)} 0`,
          right === undefined ? "100% 0" : `${at((index + 1) * width, right, 1, "1px")} 0`,
          right === undefined ? "100% 100%" : `${at((index + 1) * width, right, -1, "1px")} 100%`,
          left === undefined ? "0 100%" : `${at(index * width, left, -1)} 100%`,
        ].join(", ");
        return (
          <div
            key={id ?? `${index}-${url}`}
            className="absolute inset-0"
            style={index ? { filter: "drop-shadow(-5px 0 9px rgb(0 0 0 / 0.6))" } : undefined}
          >
            <div className="absolute inset-0 isolate overflow-hidden" style={{ clipPath: `polygon(${polygon})` }}>
              <div
                className="absolute inset-y-0 [container-type:size]"
                style={{ left: `calc(${index * width}% - 2 * var(--cut))`, width: `calc(${width}% + 4 * var(--cut))` }}
              >
                {url ? (
                  <>
                    <img
                      src={url}
                      alt=""
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className={cn(
                        "size-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
                        sample === undefined && "opacity-0",
                      )}
                      style={
                        gaps
                          ? { filter: `${filter} blur(${BACKDROP_GAPS_BLUR}px) brightness(${BACKDROP_GAPS_DIM})`, transform: `scale(${BACKDROP_BASE_SCALE})` }
                          : { filter, ...imagePlacement(framing) }
                      }
                    />
                    {gaps && sample !== undefined ? <WholeCover url={url} framing={framing} filter={filter} /> : null}
                    {grade.tint ? (
                      <span className="absolute inset-0 mix-blend-color" style={{ background: grade.tint, opacity: grade.tintAmount }} />
                    ) : null}
                  </>
                ) : (
                  <BlankCover color={blankColor} shade={BLANK_SHADES[index]} />
                )}
                <span className="absolute inset-0 bg-[hsl(198_50%_9%)] mix-blend-lighten" />
                <span className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_45%,transparent_55%,rgb(0_0_0/0.25))]" />
              </div>
            </div>
          </div>
        );
      })}
      <span className="absolute inset-0" style={{ background: `color-mix(in srgb, ${palette.bg} 10%, transparent)` }} />
      {!palette.dark && <span className="absolute inset-0 bg-[rgb(255_255_255/0.2)]" />}
      <span
        className="absolute inset-0"
        style={{ background: `radial-gradient(ellipse at 50% 40%, transparent 60%, rgb(0 0 0 / ${palette.dark ? 0.22 : 0.06}) 100%)` }}
      />
      <span className="absolute inset-0 opacity-30 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
