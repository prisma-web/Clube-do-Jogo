"use client";

import type { CoverTone } from "@clube-do-jogo/domain";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";

/** Static film grain: one small SVG noise tile, rasterized once and repeated. */
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/** Every cover is brought to about this luminance, so no slice outshines the others. */
const TARGET_LUMINANCE = 0.27;

function grade(tone: CoverTone | null | undefined) {
  const brightness = tone ? Math.min(1.6, Math.max(0.6, TARGET_LUMINANCE / Math.max(0.04, tone.luminance))) : 0.9;
  return `grayscale(1) brightness(${brightness.toFixed(2)}) contrast(0.72)`;
}

/** The cover's own hue, toned down: saturation follows how colorful it is, capped low. */
function tint(tone: CoverTone) {
  const saturation = Math.round(Math.min(0.6, Math.max(0.1, tone.colorfulness * 2.2)) * 100);
  return `hsl(${tone.hue} ${saturation}% 50%)`;
}

function slicePolygon(index: number, count: number) {
  const left = index === 0 ? ["0 0", "0 100%"] : ["calc(2 * var(--cut)) 0", "0 100%"];
  const right = index === count - 1 ? ["100% 0", "100% 100%"] : ["100% 0", "calc(100% - 2 * var(--cut)) 100%"];
  return `polygon(${left[0]}, ${right[0]}, ${right[1]}, ${left[1]})`;
}

/**
 * A profile header backdrop composed from the person's favorite covers: side by side, cut on one
 * shared diagonal with no gap or border, each cover turned monotone in its own dominant hue at a
 * common brightness, then pushed back like a film still (crushed contrast, grain, vignette, a veil
 * of the theme's background) and faded out at the bottom. Pure CSS over the cover images the page
 * already shows; the tones come from a tiny canvas sample (lib/cover-tone.ts). It fades in once
 * every tone is known, so covers never re-tint one by one.
 */
export function ProfileBackdrop({ covers, className }: { covers: readonly string[]; className?: string }) {
  const tones = useCoverTones(covers);
  const count = covers.length;
  if (!count) return null;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute isolate overflow-hidden transition-opacity duration-700 [--cut:1.25rem] [mask-image:linear-gradient(to_bottom,#000_50%,transparent)] motion-reduce:transition-none sm:[--cut:2rem]",
        tones ? "opacity-100" : "opacity-0",
        className,
      )}
    >
      {covers.map((url, index) => {
        const tone = tones?.[index];
        return (
          <div
            key={`${index}-${url}`}
            className="absolute inset-y-0 isolate overflow-hidden"
            style={{
              left: `calc(${(index / count) * 100}% - var(--cut))`,
              width: `calc(${100 / count}% + 2 * var(--cut) + 1px)`,
              clipPath: slicePolygon(index, count),
            }}
          >
            <img
              src={url}
              alt=""
              decoding="async"
              className="size-full object-cover object-[50%_30%]"
              style={{ filter: grade(tone) }}
            />
            {tone && <span className="absolute inset-0 mix-blend-color" style={{ background: tint(tone) }} />}
          </div>
        );
      })}
      {/* Push it back: a veil of the theme's own background, lighter still on light themes. */}
      <span className="absolute inset-0 bg-[color-mix(in_srgb,var(--bg)_48%,transparent)]" />
      <span className="absolute inset-0 bg-[light-dark(rgb(255_255_255/0.5),transparent)]" />
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_35%,light-dark(rgb(0_0_0/0.1),rgb(0_0_0/0.55))_100%)]" />
      {/* A soft pool of background where the name and avatar sit, so they read over any art. */}
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_58%,color-mix(in_srgb,var(--bg)_55%,transparent),transparent)] min-[640px]:bg-[radial-gradient(ellipse_55%_75%_at_36%_55%,color-mix(in_srgb,var(--bg)_55%,transparent),transparent)]" />
      <span className="absolute inset-0 opacity-25 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
