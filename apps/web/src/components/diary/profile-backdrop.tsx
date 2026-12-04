"use client";

import {
  BACKDROP_BASE_SCALE,
  backdropLeans,
  backdropLeavesGaps,
  backdropToneTints,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_FRAMING,
  type BackdropFraming,
  type BackdropTone,
  type CoverTone,
} from "@clube-do-jogo/domain";
import { useState } from "react";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const DISSOLVE_LAYERS = [
  "linear-gradient(to bottom, #000 calc(100% - 52px), transparent 100%)",
  "radial-gradient(var(--dissolve-rx) var(--dissolve-ry) at 50% 100%, transparent 52%, rgb(0 0 0 / 0.5) 76%, #000 100%)",
].join(", ");
const DISSOLVE: React.CSSProperties = {
  maskImage: DISSOLVE_LAYERS,
  maskComposite: "intersect",
  WebkitMaskImage: DISSOLVE_LAYERS,
  WebkitMaskComposite: "source-in",
};
const DISSOLVE_ARC = "[--dissolve-rx:230px] [--dissolve-ry:94px] sm:[--dissolve-rx:250px] sm:[--dissolve-ry:123px]";

export const BACKDROP_CUT = "[--cut:3rem] sm:[--cut:5rem]";
export const BACKDROP_OVERHANG = "h-[calc(100%+3rem)] sm:h-[calc(100%+4rem)]";
export const IDENTITY_IN_BACKDROP = "top-[calc(100%-5.75rem)] sm:top-[calc(100%-7.5rem)]";
export const IDENTITY_OVER_BAND = "-mt-11 sm:-mt-14";

const TARGET_LUMINANCE = 0.3;

function grade(sample: CoverTone | null | undefined, depth: number) {
  const level = sample ? Math.min(1.7, Math.max(0.6, TARGET_LUMINANCE / Math.max(0.04, sample.luminance))) : 0.9;
  return `grayscale(1) brightness(${(level * depth).toFixed(2)}) contrast(1.3)`;
}

export function toneColor(tone: BackdropTone) {
  return tone.key === "accent" ? "var(--accent)" : `hsl(${tone.hue} ${tone.saturation}% 50%)`;
}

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

function BlankCover({ tone, shade }: { tone: BackdropTone; shade: number }) {
  const color = backdropToneTints(tone) ? toneColor(tone) : "hsl(0 0% 50%)";
  const tint = (amount: number) => `color-mix(in oklab, ${color} ${Math.round(amount * shade)}%, hsl(198 20% 9%))`;
  return <span className="absolute inset-0" style={{ background: `linear-gradient(160deg, ${tint(95)}, ${tint(38)} 85%)` }} />;
}

export interface BackdropPanel {
  id?: string;
  url: string;
  framing?: BackdropFraming;
}

export function ProfileBackdrop({
  panels,
  seed,
  cuts,
  tone,
  intensity = DEFAULT_BACKDROP_INTENSITY,
  className,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  cuts?: readonly number[] | null;
  tone: BackdropTone;
  intensity?: number;
  className?: string;
}) {
  const covers = panels.map((panel) => panel.url);
  const tones = useCoverTones(covers);
  const color = toneColor(tone);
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
        DISSOLVE_ARC,
        className,
      )}
      style={DISSOLVE}
    >
      {slots.map(({ id, url, framing = DEFAULT_FRAMING }, index) => {
        const sample = tones[index];
        const filter = grade(sample, tone.depth);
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
                      decoding="async"
                      className={cn(
                        "size-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
                        sample === undefined && "opacity-0",
                      )}
                      style={
                        gaps
                          ? { filter: `${filter} blur(12px) brightness(0.55)`, transform: `scale(${BACKDROP_BASE_SCALE})` }
                          : { filter, ...imagePlacement(framing) }
                      }
                    />
                    {gaps && sample !== undefined ? <WholeCover url={url} framing={framing} filter={filter} /> : null}
                    {backdropToneTints(tone) && intensity > 0 ? (
                      <span className="absolute inset-0 mix-blend-color" style={{ background: color, opacity: intensity / 100 }} />
                    ) : null}
                  </>
                ) : (
                  <BlankCover tone={tone} shade={BLANK_SHADES[index]} />
                )}
                <span className="absolute inset-0 bg-[hsl(198_50%_9%)] mix-blend-lighten" />
                <span className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_45%,transparent_55%,rgb(0_0_0/0.25))]" />
              </div>
            </div>
          </div>
        );
      })}
      <span className="absolute inset-0 bg-[color-mix(in_srgb,var(--bg)_10%,transparent)]" />
      <span className="absolute inset-0 bg-[light-dark(rgb(255_255_255/0.2),transparent)]" />
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_60%,light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.22))_100%)]" />
      <span className="absolute inset-0 opacity-30 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
