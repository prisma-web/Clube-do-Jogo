"use client";

import type { CoverTone } from "@clube-do-jogo/domain";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";

/** Static film grain: one small SVG noise tile, rasterized once and repeated. */
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/** Every cover is brought to about this luminance, so no slice outshines the others. */
const TARGET_LUMINANCE = 0.3;

/** A small deterministic generator (mulberry32) seeded from a string: same profile, same cuts. */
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

/**
 * The cuts between slices: they alternate "/" and "\" and each leans by its own amount, in units of
 * `--cut` (the half-width of the slant). The first direction is random too, all from the seed.
 */
function cuts(count: number, seed: string) {
  const next = random(seed);
  const first = next() < 0.5 ? 1 : -1;
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => (index % 2 ? -first : first) * (0.45 + next() * 1.1));
}

function grade(tone: CoverTone | null | undefined) {
  const brightness = tone ? Math.min(1.7, Math.max(0.6, TARGET_LUMINANCE / Math.max(0.04, tone.luminance))) : 0.9;
  // Grayscale first so each cover is re-colored in its own hue below; a filmic contrast curve.
  return `grayscale(1) brightness(${brightness.toFixed(2)}) contrast(1.3)`;
}

/** Mid-tones and highlights in the cover's own hue, its strength following how colorful it is. */
function tint(tone: CoverTone) {
  const saturation = Math.round(Math.min(0.72, Math.max(0.2, tone.colorfulness * 2.8)) * 100);
  return `hsl(${tone.hue} ${saturation}% 50%)`;
}

/** `x` along the container at a cut: `center` in %, plus/minus the slant at that edge. */
const at = (center: number, lean: number, sign: 1 | -1, extra = "0px") =>
  `calc(${center}% + ${sign * lean} * var(--cut) + ${extra})`;

/**
 * A profile header backdrop composed from the person's favorite covers, like a film poster split
 * into panels: the covers side by side, separated by diagonal cuts that alternate direction and
 * vary in slant (deterministic per profile, so it never jumps between visits), with no gap or bar.
 * Each panel is graded like a film still: monotone in the cover's own hue at a common brightness,
 * a contrasty curve, teal-lifted shadows, its own vignette and a shadow cast across the cut onto the
 * neighbour, so the panels read as separate. Over the whole: grain, a vignette and a veil of the
 * theme's background so the name stays legible; it fades out at the bottom. Pure CSS over the cover
 * images the page already shows; the tones come from a tiny canvas sample (lib/cover-tone.ts). It
 * fades in once every tone is known, so covers never re-tint one by one.
 */
export function ProfileBackdrop({
  covers,
  seed,
  className,
}: {
  covers: readonly string[];
  /** Picks the cuts; the profile id keeps them stable. */
  seed: string;
  className?: string;
}) {
  const tones = useCoverTones(covers);
  const count = covers.length;
  if (!count) return null;
  const leans = cuts(count, seed);
  const width = 100 / count;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute isolate overflow-hidden transition-opacity duration-700 [--cut:3rem] [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] motion-reduce:transition-none sm:[--cut:5rem]",
        tones ? "opacity-100" : "opacity-0",
        className,
      )}
    >
      {covers.map((url, index) => {
        const tone = tones?.[index];
        const left = leans[index - 1];
        const right = leans[index];
        // Top-left, top-right, bottom-right, bottom-left of this panel. The right edge reaches 1px
        // past the cut, under the next panel, so no seam of background shows through.
        const polygon = [
          left === undefined ? "0 0" : `${at(index * width, left, 1)} 0`,
          right === undefined ? "100% 0" : `${at((index + 1) * width, right, 1, "1px")} 0`,
          right === undefined ? "100% 100%" : `${at((index + 1) * width, right, -1, "1px")} 100%`,
          left === undefined ? "0 100%" : `${at(index * width, left, -1)} 100%`,
        ].join(", ");
        return (
          // The wrapper's drop shadow falls across the cut onto the previous panel.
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
                  className="size-full scale-110 object-cover object-[50%_30%]"
                  style={{ filter: grade(tone) }}
                />
                {tone && <span className="absolute inset-0 mix-blend-color" style={{ background: tint(tone) }} />}
                {/* Lifted, cool shadows: nothing in the panel gets darker than a deep teal. */}
                <span className="absolute inset-0 bg-[hsl(198_50%_9%)] mix-blend-lighten" />
                {/* The panel's own vignette. */}
                <span className="absolute inset-0 bg-[radial-gradient(ellipse_70%_65%_at_50%_45%,transparent_40%,rgb(0_0_0/0.6))]" />
              </div>
            </div>
          </div>
        );
      })}
      {/* Push it back: a veil of the theme's own background, lighter still on light themes. */}
      <span className="absolute inset-0 bg-[color-mix(in_srgb,var(--bg)_32%,transparent)]" />
      <span className="absolute inset-0 bg-[light-dark(rgb(255_255_255/0.5),transparent)]" />
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_45%,light-dark(rgb(0_0_0/0.12),rgb(0_0_0/0.6))_100%)]" />
      {/* A soft pool of background where the name and avatar sit, so they read over any art. */}
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_75%_30%_at_35%_22%,color-mix(in_srgb,var(--bg)_60%,transparent),transparent)] sm:bg-[radial-gradient(ellipse_55%_45%_at_32%_30%,color-mix(in_srgb,var(--bg)_60%,transparent),transparent)]" />
      <span className="absolute inset-0 opacity-30 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
