import {
  QUICK_CARD_BACK,
  QUICK_CARD_GLARE,
  quickCardEnamel,
  quickCardFoilRecipe,
  type QuickCardBlend,
  type QuickCardColor,
  type QuickCardFoil,
  type QuickCardFoilLayer,
  type QuickCardPaint,
  type QuickCardStop,
} from '@clube-do-jogo/domain';

export interface NativeLayer {
  readonly blend: QuickCardBlend;
  readonly images: readonly NativeImage[];
  readonly paintBlend?: QuickCardBlend;
  readonly mx: number;
  readonly my: number;
  readonly o0: number;
  readonly o1: number;
}

export interface NativeImage {
  readonly image: string;
  readonly size?: string;
}

export interface NativeRecipe {
  readonly art: readonly NativeLayer[];
  readonly frame: readonly NativeLayer[];
  readonly edge: NativeLayer;
  readonly gold: boolean;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = s / 100;
  const light = l / 100;
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const part = (t: number) => {
    const k = ((t % 1) + 1) % 1;
    if (k < 1 / 6) return p + (q - p) * 6 * k;
    if (k < 1 / 2) return q;
    if (k < 2 / 3) return p + (q - p) * (2 / 3 - k) * 6;
    return p;
  };
  const channel = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return [channel(part(hue + 1 / 3)), channel(part(hue)), channel(part(hue - 1 / 3))];
}

export function nativeColor(color: QuickCardColor): string {
  if (typeof color !== 'string') {
    const [r, g, b] = hslToRgb(color.h, color.s, color.l);
    return `rgba(${r}, ${g}, ${b}, ${color.a})`;
  }
  const value = color.trim();
  if (value === 'transparent') return 'rgba(0, 0, 0, 0)';
  const rgb = value.match(/^rgba?\(([^)]*)\)$/i);
  if (!rgb) return value;
  const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  return `rgba(${parseFloat(parts[0])}, ${parseFloat(parts[1])}, ${parseFloat(parts[2])}, ${alpha})`;
}

function flatStops(stops: readonly QuickCardStop[], shift = 0): string[] {
  const out: string[] = [];
  for (const stop of stops) {
    const color = nativeColor(stop.color);
    out.push(`${color} ${Number((stop.at + shift).toFixed(3))}%`);
    if (stop.to !== undefined) out.push(`${color} ${Number((stop.to + shift).toFixed(3))}%`);
  }
  return out;
}

function repeatedStops(stops: readonly QuickCardStop[]): string {
  const last = stops[stops.length - 1];
  const period = last.to ?? last.at;
  if (!(period > 0)) return flatStops(stops).join(', ');
  const out: string[] = [];
  for (let shift = 0; shift < 100; shift += period) out.push(...flatStops(stops, shift));
  return out.join(', ');
}

function paintImages(paint: QuickCardPaint): NativeImage[] {
  switch (paint.kind) {
    case 'bands':
      return [{ image: `linear-gradient(${paint.angle}deg, ${repeatedStops(paint.stops)})` }];
    case 'linear':
      return [{ image: `linear-gradient(${paint.angle}deg, ${flatStops(paint.stops).join(', ')})` }];
    case 'glow':
      return [{ image: `radial-gradient(circle at 50% 50%, ${flatStops(paint.stops).join(', ')})` }];
    case 'spots':
      return paint.spots.map((spot) => ({ image: `radial-gradient(ellipse ${spot.w}% ${spot.h}% at ${spot.x}% ${spot.y}%, ${nativeColor(spot.color)}, rgba(0, 0, 0, 0))` }));
    case 'stars': {
      const color = nativeColor(paint.color);
      return paint.stars.map((star) => ({
        image: `radial-gradient(circle at ${star.x}% ${star.y}%, ${color} 0px, ${color} ${star.r}px, rgba(0, 0, 0, 0) ${Number((star.r * 2.2).toFixed(2))}px)`,
        size: `${star.tileW}% ${star.tileH}%`,
      }));
    }
  }
}

export function nativeLayer(layer: QuickCardFoilLayer): NativeLayer {
  return {
    blend: layer.blend,
    images: layer.paints.flatMap(paintImages),
    paintBlend: layer.paintBlend,
    mx: layer.mx,
    my: layer.my,
    o0: layer.o0,
    o1: layer.o1,
  };
}

const recipes = new Map<string, NativeRecipe>();

export function nativeRecipe(foil: QuickCardFoil, seed: number): NativeRecipe {
  const key = `${foil}:${seed}`;
  let recipe = recipes.get(key);
  if (!recipe) {
    const source = quickCardFoilRecipe(foil, seed);
    recipe = { art: source.art.map(nativeLayer), frame: source.frame.map(nativeLayer), edge: nativeLayer(source.edge), gold: source.gold };
    recipes.set(key, recipe);
  }
  return recipe;
}

export const GLARE: readonly NativeLayer[] = QUICK_CARD_GLARE.map(nativeLayer);
export const BACK_FOIL: readonly NativeLayer[] = QUICK_CARD_BACK.art.map(nativeLayer);
export const BACK_SWEEP: NativeLayer = nativeLayer(QUICK_CARD_BACK.sweep);
export const BACK_EDGE: NativeLayer = nativeLayer(QUICK_CARD_BACK.edge);

export function enamel(hue: number, gold: boolean): { hi: string; lo: string } {
  const colors = quickCardEnamel(hue, gold);
  return { hi: nativeColor(colors.hi), lo: nativeColor(colors.lo) };
}

export function genreHsl(hue: number, s: number, l: number, a = 1): string {
  return nativeColor({ h: hue, s, l, a });
}
