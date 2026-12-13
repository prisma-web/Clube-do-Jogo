import {
  QUICK_CARD_GLARE,
  quickCardFoilRecipe,
  quickCardStyle,
  type QuickCardBlend,
  type QuickCardFoilLayer,
  type QuickCardPaint,
  type QuickCardStop,
} from '@clube-do-jogo/domain';
import { CARD_RATIO, cardEdge } from './geometry';
import { nativeColor } from './paint';

export const HOT_DAMPING = 0.6;

export type FoilBlend = 'srcOver' | 'colorDodge' | 'hardLight' | 'softLight' | 'screen' | 'overlay' | 'multiply';

const BLENDS: Record<QuickCardBlend, FoilBlend> = {
  normal: 'srcOver',
  'color-dodge': 'colorDodge',
  'hard-light': 'hardLight',
  'soft-light': 'softLight',
  screen: 'screen',
  overlay: 'overlay',
  multiply: 'multiply',
};

export function foilBlend(blend: QuickCardBlend): FoilBlend {
  return BLENDS[blend];
}

export interface FoilBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Point = readonly [number, number];

export type FoilShape =
  | { kind: 'linear'; from: Point; to: Point; colors: string[]; positions: number[]; repeat: boolean }
  | { kind: 'radial'; center: Point; radius: number; scaleY: number; colors: string[]; positions: number[] }
  | { kind: 'dots'; origin: Point; tile: Point; at: Point; radius: number; color: string };

export interface FoilPlan {
  blend: FoilBlend;
  mix: FoilBlend;
  shapes: FoilShape[];
  box: FoilBox;
  mx: number;
  my: number;
  o0: number;
  o1: number;
  damping: number;
}

export interface CardFoilPlan {
  width: number;
  height: number;
  edge: FoilPlan;
  art: FoilPlan[];
  frame: FoilPlan[];
  band: number | null;
  glare: FoilPlan[];
}

export function cssGradientLine(angle: number, box: FoilBox): { from: Point; to: Point; length: number } {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const length = Math.abs(box.width * dx) + Math.abs(box.height * dy);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return { from: [cx - (dx * length) / 2, cy - (dy * length) / 2], to: [cx + (dx * length) / 2, cy + (dy * length) / 2], length };
}

function flatStops(stops: readonly QuickCardStop[], scale: number): { colors: string[]; positions: number[] } {
  const colors: string[] = [];
  const positions: number[] = [];
  for (const stop of stops) {
    const color = nativeColor(stop.color);
    colors.push(color);
    positions.push(stop.at / scale);
    if (stop.to !== undefined) {
      colors.push(color);
      positions.push(stop.to / scale);
    }
  }
  return { colors, positions };
}

export function bandPeriod(stops: readonly QuickCardStop[]): number {
  const last = stops[stops.length - 1];
  return last.to ?? last.at;
}

function linearShape(angle: number, stops: readonly QuickCardStop[], box: FoilBox, period: number | null): FoilShape {
  const line = cssGradientLine(angle, box);
  if (period === null || !(period > 0)) return { kind: 'linear', from: line.from, to: line.to, ...flatStops(stops, 100), repeat: false };
  const reach = period / 100;
  const to: Point = [line.from[0] + (line.to[0] - line.from[0]) * reach, line.from[1] + (line.to[1] - line.from[1]) * reach];
  return { kind: 'linear', from: line.from, to, ...flatStops(stops, period), repeat: true };
}

export function paintShapes(paint: QuickCardPaint, box: FoilBox): FoilShape[] {
  switch (paint.kind) {
    case 'bands':
      return [linearShape(paint.angle, paint.stops, box, bandPeriod(paint.stops))];
    case 'linear':
      return [linearShape(paint.angle, paint.stops, box, null)];
    case 'glow':
      return [{ kind: 'radial', center: [box.x + box.width / 2, box.y + box.height / 2], radius: Math.hypot(box.width, box.height) / 2, scaleY: 1, ...flatStops(paint.stops, 100) }];
    case 'spots':
      return paint.spots.map((spot) => {
        const rx = (spot.w / 100) * box.width;
        const ry = (spot.h / 100) * box.height;
        return { kind: 'radial', center: [box.x + (spot.x / 100) * box.width, box.y + (spot.y / 100) * box.height], radius: rx, scaleY: ry / rx, colors: [nativeColor(spot.color), 'rgba(0, 0, 0, 0)'], positions: [0, 1] };
      });
    case 'stars': {
      const color = nativeColor(paint.color);
      return paint.stars.map((star) => {
        const tile: Point = [(star.tileW / 100) * box.width, (star.tileH / 100) * box.height];
        return { kind: 'dots', origin: [box.x, box.y], tile, at: [(star.x / 100) * tile[0], (star.y / 100) * tile[1]], radius: star.r, color };
      });
    }
  }
}

export function foilPlan(layer: QuickCardFoilLayer, box: FoilBox, hot: boolean): FoilPlan {
  const shapes = layer.paints.flatMap((paint) => paintShapes(paint, box));
  return {
    blend: foilBlend(layer.blend),
    mix: layer.paintBlend ? foilBlend(layer.paintBlend) : 'srcOver',
    shapes: layer.paintBlend ? shapes : shapes.reverse(),
    box,
    mx: layer.mx,
    my: layer.my,
    o0: layer.o0,
    o1: layer.o1,
    damping: hot ? HOT_DAMPING : 1,
  };
}

export function cardFoilPlan(gameId: string, width: number): CardFoilPlan {
  const height = width * CARD_RATIO;
  const style = quickCardStyle(gameId);
  const recipe = quickCardFoilRecipe(style.foil, style.seed);
  const ring: FoilBox = { x: -width / 2, y: -height / 2, width: width * 2, height: height * 2 };
  const face: FoilBox = { x: cardEdge(width) - width / 2, y: cardEdge(width) - height / 2, width: width * 2, height: height * 2 };
  return {
    width,
    height,
    edge: foilPlan(recipe.edge, ring, false),
    art: recipe.art.map((layer, index) => foilPlan(layer, face, index === 0)),
    frame: recipe.frame.map((layer, index) => foilPlan(layer, face, index === 0)),
    band: recipe.frame.length ? (width / 100) * 3.4 : null,
    glare: QUICK_CARD_GLARE.map((layer) => foilPlan(layer, face, false)),
  };
}

export function tiltMagnitude(nx: number, ny: number): number {
  'worklet';
  return Math.min(1, Math.hypot(nx, ny) * 1.25);
}

export function motionAmount(x: number, y: number, response: number): number {
  'worklet';
  return Math.min(1, Math.hypot(x, y) * response);
}

export function motionStrength(rest: number, moving: number, amount: number): number {
  'worklet';
  return rest + (moving - rest) * amount;
}

export function foilMotion(
  plan: { mx: number; my: number; o0: number; o1: number; damping: number },
  width: number,
  height: number,
  nx: number,
  ny: number,
): { dx: number; dy: number; opacity: number } {
  'worklet';
  return {
    dx: (plan.mx / 100) * width * 2 * nx,
    dy: (plan.my / 100) * height * 2 * ny,
    opacity: (plan.o0 + (plan.o1 - plan.o0) * tiltMagnitude(nx, ny)) * plan.damping,
  };
}
