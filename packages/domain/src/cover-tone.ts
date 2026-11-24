// The tone of a cover, read from a small RGBA sample of it (a few hundred pixels). Used to tint
// each cover of a generated backdrop in its own color while keeping every cover equally bright.

export interface CoverTone {
  /** Dominant hue in degrees (0–359). Meaningless when `colorfulness` is near 0. */
  hue: number;
  /** How colorful the cover is overall, 0 (gray) to 1 (fully saturated everywhere). */
  colorfulness: number;
  /** Mean relative luminance, 0 (black) to 1 (white). */
  luminance: number;
}

const BUCKETS = 24;

/**
 * Dominant hue, colorfulness and mean luminance of RGBA pixels. Each pixel votes for its hue with
 * its chroma, so dark, light and gray areas barely count; the winning hue is the chroma-weighted
 * circular mean of the strongest bucket and its two neighbours.
 */
export function coverTone(rgba: ArrayLike<number>): CoverTone | null {
  const votes = new Float64Array(BUCKETS);
  const sines = new Float64Array(BUCKETS);
  const cosines = new Float64Array(BUCKETS);
  let pixels = 0;
  let luminance = 0;
  let chromaSum = 0;
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (rgba[index + 3] < 128) continue;
    const r = rgba[index] / 255;
    const g = rgba[index + 1] / 255;
    const b = rgba[index + 2] / 255;
    pixels++;
    luminance += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    chromaSum += chroma;
    if (chroma < 0.04) continue;
    let hue =
      max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    hue = (hue * 60 + 360) % 360;
    const bucket = Math.floor(hue / (360 / BUCKETS)) % BUCKETS;
    const radians = (hue * Math.PI) / 180;
    votes[bucket] += chroma;
    sines[bucket] += Math.sin(radians) * chroma;
    cosines[bucket] += Math.cos(radians) * chroma;
  }
  if (!pixels) return null;
  let best = 0;
  for (let bucket = 1; bucket < BUCKETS; bucket++) {
    const around = (b: number) => votes[(b + BUCKETS - 1) % BUCKETS] + votes[b] + votes[(b + 1) % BUCKETS];
    if (around(bucket) > around(best)) best = bucket;
  }
  let sin = 0;
  let cos = 0;
  for (const bucket of [best - 1, best, best + 1].map((b) => (b + BUCKETS) % BUCKETS)) {
    sin += sines[bucket];
    cos += cosines[bucket];
  }
  const hue = sin || cos ? Math.round(((Math.atan2(sin, cos) * 180) / Math.PI + 360) % 360) : 0;
  return {
    hue: hue % 360,
    colorfulness: Math.min(1, chromaSum / pixels),
    luminance: luminance / pixels,
  };
}
