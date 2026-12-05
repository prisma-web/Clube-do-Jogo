import type { QuickCardFoil } from "@clube-do-jogo/domain";

export type FoilLayer = {
  readonly blend: string;
  readonly background: string;
  readonly mx: number;
  readonly my: number;
  readonly o0: number;
  readonly o1: number;
  readonly backgroundBlend?: string;
};

export type FoilRecipe = {
  readonly art: readonly FoilLayer[];
  readonly frame?: readonly FoilLayer[];
  readonly edge?: string;
  readonly edgeBoost?: boolean;
  readonly gold?: boolean;
};

const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${((h % 360) + 360) % 360} ${s}% ${l}% / ${a})`;

function layer(blend: string, background: string, mx: number, my: number, o0: number, o1: number, backgroundBlend?: string): FoilLayer {
  return { blend, background, mx, my, o0, o1, backgroundBlend };
}

function hueBands(h0: number, angle: number, period: number, s: number, l: number, a = 1, steps = 6) {
  const stops: string[] = [];
  for (let k = 0; k <= steps; k++) stops.push(`${hsl(h0 + k * (360 / steps), s, l, a)} ${((k * period) / steps).toFixed(2)}%`);
  return `repeating-linear-gradient(${angle}deg, ${stops.join(", ")})`;
}

export function foilStars(seed: number, color: string, sizes: readonly (readonly [number, number, number])[]) {
  return sizes
    .map(([tw, th, r], i) => {
      const x = 10 + ((seed >>> (i * 3)) % 80);
      const y = 10 + ((seed >>> (i * 5 + 1)) % 80);
      return `radial-gradient(circle at ${x}% ${y}%, ${color} 0 ${r}px, transparent ${r * 2.2}px) 0 0 / ${tw}% ${th}%`;
    })
    .join(", ");
}

export function holoEdge(h: number, angle: number) {
  return `repeating-linear-gradient(${angle}deg, #c9ced8 0%, ${hsl(h, 85, 78)} 6%, #f4f6fb 11%, ${hsl(h + 120, 85, 74)} 17%, #aab0bc 22%, ${hsl(h + 240, 85, 78)} 28%, #c9ced8 34%)`;
}

const RECIPES: Record<QuickCardFoil, (s: number) => FoilRecipe> = {
  rainbow: (s) => {
    const h = s % 360;
    const a = 112 + ((s >>> 9) % 40);
    const p = 10 + ((s >>> 13) % 6);
    return {
      art: [
        layer("color-dodge", hueBands(h, a, p, 80, 30), 30, 22, 0.16, 0.95),
        layer("hard-light", hueBands(h + 40, a + 12, p * 1.7, 70, 56, 0.8), 18, 14, 0.05, 0.3),
      ],
    };
  },
  cosmos: (s) => {
    const h = s % 360;
    return {
      art: [
        layer("screen", foilStars(s, "rgba(255,255,255,.95)", [[9, 7.5, 0.8], [14, 12, 1.1], [23, 19, 1.5], [37, 31, 2]]), 26, 20, 0.22, 1),
        layer(
          "color-dodge",
          `radial-gradient(ellipse 26% 18% at 30% 35%, ${hsl(h, 90, 40)}, transparent), radial-gradient(ellipse 30% 22% at 70% 60%, ${hsl(h + 120, 90, 38)}, transparent), radial-gradient(ellipse 22% 26% at 45% 78%, ${hsl(h + 230, 90, 40)}, transparent), radial-gradient(ellipse 20% 16% at 78% 22%, ${hsl(h + 60, 90, 42)}, transparent)`,
          -16,
          -12,
          0.12,
          0.9,
        ),
      ],
    };
  },
  pillar: (s) => {
    const h = s % 360;
    const a = 78 + ((s >>> 9) % 24);
    const p = 2.6 + ((s >>> 14) % 10) / 10;
    const lines = `repeating-linear-gradient(${a}deg, ${hsl(h, 70, 4)} 0%, ${hsl(h, 70, 4)} ${p * 0.55}%, ${hsl(h + 30, 100, 55)} ${p * 0.7}%, ${hsl(h + 60, 80, 6)} ${p * 0.85}%, ${hsl(h, 70, 4)} ${p}%)`;
    return {
      art: [
        layer("color-dodge", `${lines}, ${hueBands(h, a + 90, 30, 100, 50)}`, 34, 8, 0.18, 0.95, "multiply"),
        layer("hard-light", hueBands(h + 90, a - 4, 22, 60, 52, 0.7), -12, -6, 0.02, 0.12),
      ],
    };
  },
  gold: (s) => {
    const a = 120 + ((s >>> 9) % 30);
    const p = 22 + ((s >>> 13) % 8);
    const sheen = `repeating-linear-gradient(${a}deg, #7a5a1c 0%, #b8902f ${p * 0.2}%, #fff0bd ${p * 0.32}%, #c9a04a ${p * 0.45}%, #80601f ${p * 0.7}%, #ecd08a ${p * 0.86}%, #7a5a1c ${p}%)`;
    return {
      art: [
        layer("soft-light", sheen, 28, 20, 0.5, 0.95),
        layer("screen", foilStars(s, "rgba(255,222,140,.95)", [[10, 8, 1.1], [15, 12, 1.5], [23, 19, 2.1]]), 20, 16, 0.15, 0.95),
      ],
      gold: true,
      edge: `repeating-linear-gradient(${a}deg, #6e4c12 0%, #f8e3a0 8%, #b98a2e 16%, #fff6d0 22%, #8a6418 30%)`,
    };
  },
  reverse: (s) => {
    const h = s % 360;
    const a = 105 + ((s >>> 9) % 50);
    return {
      art: [],
      frame: [
        layer("color-dodge", hueBands(h, a, 16, 75, 30), 30, 22, 0.2, 0.95),
        layer("screen", foilStars(s, "rgba(255,255,255,.9)", [[12, 13, 1.1], [19, 21, 1.6]]), 18, 14, 0.15, 0.9),
      ],
      edgeBoost: true,
    };
  },
  prism: (s) => {
    const h = s % 360;
    const a = 30 + ((s >>> 9) % 30);
    const c = 1.1 + ((s >>> 13) % 5) / 10;
    const hatch = `repeating-linear-gradient(${a}deg, transparent 0 ${c}%, rgba(255,255,255,.34) ${c}% ${c + 0.16}%), repeating-linear-gradient(${a + 90}deg, transparent 0 ${c * 1.3}%, ${hsl(h + 180, 100, 85, 0.3)} ${c * 1.3}% ${c * 1.3 + 0.16}%)`;
    return {
      art: [
        layer("color-dodge", hueBands(h, a + 70, 34, 80, 32, 1, 8), 24, 30, 0.15, 0.95),
        layer("hard-light", hatch, -20, -20, 0.02, 0.34),
      ],
    };
  },
};

export function foilRecipe(foil: QuickCardFoil, seed: number): FoilRecipe {
  return RECIPES[foil](seed);
}

export const GLARE_LAYERS: readonly (FoilLayer & { className: string })[] = [
  { ...layer("overlay", "", 22, 22, 0, 0.9), className: "qc-glare" },
  { ...layer("screen", "", 22, 22, 0, 0.8), className: "qc-glare2" },
];

export const BACK_FOIL: readonly FoilLayer[] = [
  layer("color-dodge", "repeating-linear-gradient(118deg, #3b2f86 0%, #0f5c57 4.5%, #8a3229 9%, #8c5f12 13.5%, #3b2f86 18%)", 30, 22, 0.2, 0.95),
  layer("screen", foilStars(7, "rgba(255,255,255,.9)", [[9, 7.5, 0.8], [15, 12, 1.1], [26, 21, 1.6]]), -22, -18, 0.25, 0.95),
];

export const BACK_SWEEP = layer("overlay", "linear-gradient(115deg, rgba(255,255,255,0) 40%, rgba(255,255,255,.55) 50%, rgba(255,255,255,0) 60%)", 40, 10, 0.15, 0.9);

export function enamel(hue: number, gold: boolean) {
  return gold ? { hi: "#6b4a14", lo: "#24170a" } : { hi: hsl(hue, 55, 34), lo: hsl(hue, 62, 12) };
}
