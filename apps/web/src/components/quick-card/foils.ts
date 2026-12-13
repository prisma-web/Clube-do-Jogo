import {
  QUICK_CARD_BACK,
  QUICK_CARD_GLARE,
  quickCardEnamel,
  quickCardFoilRecipe,
  type QuickCardColor,
  type QuickCardFoil,
  type QuickCardFoilLayer,
  type QuickCardPaint,
  type QuickCardStop,
} from "@clube-do-jogo/domain";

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
  readonly edge: FoilLayer;
  readonly gold: boolean;
};

export function cssColor(color: QuickCardColor): string {
  return typeof color === "string" ? color : `hsl(${color.h} ${color.s}% ${color.l}% / ${color.a})`;
}

function cssStops(stops: readonly QuickCardStop[]): string {
  return stops.map((stop) => `${cssColor(stop.color)} ${stop.at}%${stop.to === undefined ? "" : ` ${stop.to}%`}`).join(", ");
}

export function cssPaint(paint: QuickCardPaint): string {
  switch (paint.kind) {
    case "bands":
      return `repeating-linear-gradient(${paint.angle}deg, ${cssStops(paint.stops)})`;
    case "linear":
      return `linear-gradient(${paint.angle}deg, ${cssStops(paint.stops)})`;
    case "glow":
      return `radial-gradient(circle at 50% 50%, ${cssStops(paint.stops)})`;
    case "spots":
      return paint.spots
        .map((spot) => `radial-gradient(ellipse ${spot.w}% ${spot.h}% at ${spot.x}% ${spot.y}%, ${cssColor(spot.color)}, transparent)`)
        .join(", ");
    case "stars":
      return paint.stars
        .map(
          (star) =>
            `radial-gradient(circle at ${star.x}% ${star.y}%, ${cssColor(paint.color)} 0 ${star.r}px, transparent ${star.r * 2.2}px) 0 0 / ${star.tileW}% ${star.tileH}%`,
        )
        .join(", ");
  }
}

export function cssLayer(layer: QuickCardFoilLayer): FoilLayer {
  return {
    blend: layer.blend,
    background: layer.paints.map(cssPaint).join(", "),
    mx: layer.mx,
    my: layer.my,
    o0: layer.o0,
    o1: layer.o1,
    backgroundBlend: layer.paintBlend,
  };
}

export function foilRecipe(foil: QuickCardFoil, seed: number): FoilRecipe {
  const recipe = quickCardFoilRecipe(foil, seed);
  return {
    art: recipe.art.map(cssLayer),
    frame: recipe.frame.length > 0 ? recipe.frame.map(cssLayer) : undefined,
    edge: cssLayer(recipe.edge),
    gold: recipe.gold,
  };
}

const GLARE_CLASSES = ["qc-glare", "qc-glare2"] as const;

export const GLARE_LAYERS: readonly (FoilLayer & { className: string })[] = QUICK_CARD_GLARE.map((layer, index) => ({
  ...cssLayer(layer),
  className: GLARE_CLASSES[index],
}));

export const BACK_FOIL: readonly FoilLayer[] = QUICK_CARD_BACK.art.map(cssLayer);

export const BACK_SWEEP: FoilLayer = cssLayer(QUICK_CARD_BACK.sweep);

export const BACK_EDGE: FoilLayer = cssLayer(QUICK_CARD_BACK.edge);

const GOLD_SHEEN: readonly QuickCardStop[] = [
  { color: "rgb(255 214 110 / 0)", at: 0 },
  { color: "rgb(255 236 170 / 0.34)", at: 8 },
  { color: "rgb(214 160 58 / 0.18)", at: 14 },
  { color: "rgb(255 214 110 / 0)", at: 24 },
];

export function foilSheen(foil: QuickCardFoil, seed: number): string {
  const angle = 112 + ((seed >>> 9) % 40);
  const stops: readonly QuickCardStop[] =
    foil === "gold"
      ? GOLD_SHEEN
      : Array.from({ length: 7 }, (_, step) => ({
          color: { h: (seed + step * 60) % 360, s: 95, l: 68, a: 0.22 },
          at: step * 5,
        }));
  return `${GLARE_LAYERS[1].background}, ${cssPaint({ kind: "bands", angle, stops })}`;
}

export function enamel(hue: number, gold: boolean) {
  const colors = quickCardEnamel(hue, gold);
  return { hi: cssColor(colors.hi), lo: cssColor(colors.lo) };
}
