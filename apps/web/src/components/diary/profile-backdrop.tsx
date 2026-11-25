"use client";

import { DEFAULT_BACKDROP_INTENSITY, DEFAULT_FRAMING, type BackdropFraming, type BackdropTone, type CoverTone } from "@clube-do-jogo/domain";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const DISSOLVE_LAYERS = [
  "linear-gradient(to bottom, #000 calc(100% - 52px), transparent 100%)",
  "radial-gradient(var(--dissolve-rx, 230px) var(--dissolve-ry, 94px) at 50% 100%, transparent 52%, rgb(0 0 0 / 0.5) 76%, #000 100%)",
  "linear-gradient(to right, transparent, #000 5%, #000 95%, transparent)",
].join(", ");
const DISSOLVE: React.CSSProperties = {
  maskImage: DISSOLVE_LAYERS,
  maskComposite: "intersect",
  WebkitMaskImage: DISSOLVE_LAYERS,
  WebkitMaskComposite: "source-in, source-in",
};

const TARGET_LUMINANCE = 0.3;

function random(seed: string) {
  let state = [...seed].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761) >>> 0, 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cuts(count: number, seed: string) {
  const next = random(seed);
  const first = next() < 0.5 ? 1 : -1;
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => (index % 2 ? -first : first) * (0.45 + next() * 1.1));
}

function grade(sample: CoverTone | null | undefined, depth: number) {
  const level = sample ? Math.min(1.7, Math.max(0.6, TARGET_LUMINANCE / Math.max(0.04, sample.luminance))) : 0.9;
  return `grayscale(1) brightness(${(level * depth).toFixed(2)}) contrast(1.3)`;
}

export function toneColor(tone: BackdropTone) {
  return tone.key === "accent" ? "var(--accent)" : `hsl(${tone.hue} ${tone.saturation}% 50%)`;
}

const at = (center: number, lean: number, sign: 1 | -1, extra = "0px") =>
  `calc(${center}% + ${sign * lean} * var(--cut) + ${extra})`;

export interface BackdropPanel {
  url: string;
  framing?: BackdropFraming;
}

export function ProfileBackdrop({
  panels,
  seed,
  tone,
  intensity = DEFAULT_BACKDROP_INTENSITY,
  className,
}: {
  panels: readonly BackdropPanel[];
  seed: string;
  tone: BackdropTone;
  intensity?: number;
  className?: string;
}) {
  const covers = panels.map((panel) => panel.url);
  const tones = useCoverTones(covers);
  const color = toneColor(tone);
  const count = covers.length;
  if (!count) return null;
  const leans = cuts(count, seed);
  const width = 100 / count;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute isolate overflow-hidden transition-opacity duration-700 [--cut:3rem] motion-reduce:transition-none sm:[--cut:5rem]",
        tones ? "opacity-100" : "opacity-0",
        className,
      )}
      style={DISSOLVE}
    >
      {panels.map(({ url, framing = DEFAULT_FRAMING }, index) => {
        const sample = tones?.[index];
        const focus = `${framing.x * 100}% ${framing.y * 100}%`;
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
            key={`${index}-${url}`}
            className="absolute inset-0"
            style={index ? { filter: "drop-shadow(-5px 0 9px rgb(0 0 0 / 0.6))" } : undefined}
          >
            <div className="absolute inset-0 isolate overflow-hidden" style={{ clipPath: `polygon(${polygon})` }}>
              <div
                className="absolute inset-y-0"
                style={{ left: `calc(${index * width}% - 2 * var(--cut))`, width: `calc(${width}% + 4 * var(--cut))` }}
              >
                <img
                  src={url}
                  alt=""
                  decoding="async"
                  className="size-full object-cover"
                  style={{
                    filter: grade(sample, tone.depth),
                    objectPosition: focus,
                    transformOrigin: focus,
                    transform: `scale(${(1.1 * framing.zoom).toFixed(3)})`,
                  }}
                />
                {(tone.saturation > 0 || tone.key === "accent") && intensity > 0 ? (
                  <span className="absolute inset-0 mix-blend-color" style={{ background: color, opacity: intensity / 100 }} />
                ) : null}
                <span className="absolute inset-0 bg-[hsl(198_50%_9%)] mix-blend-lighten" />
                <span className="absolute inset-0 bg-[radial-gradient(ellipse_70%_65%_at_50%_45%,transparent_40%,rgb(0_0_0/0.6))]" />
              </div>
            </div>
          </div>
        );
      })}
      <span className="absolute inset-0 bg-[color-mix(in_srgb,var(--bg)_22%,transparent)]" />
      <span className="absolute inset-0 bg-[light-dark(rgb(255_255_255/0.5),transparent)]" />
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_45%,light-dark(rgb(0_0_0/0.12),rgb(0_0_0/0.6))_100%)]" />
      <span className="absolute inset-0 opacity-30 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
