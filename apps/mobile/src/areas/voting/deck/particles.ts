import { BlendMode, PaintStyle, Skia, TileMode, type SkCanvas, type SkColor, type SkImage, type SkPaint, type SkRect, type SkRSXform } from '@shopify/react-native-skia';
import { QUICK_CARD_BACK_DOTS } from '@clube-do-jogo/domain';
import { hexMix } from '../../../theme/hex';
import { phase } from './entrance';
import { placeDust, placeStreaks, placeWisps, PARTICLE_CELL as CELL } from './particle-motion';
import { DECK_FINALE, DECK_STYLE, DECK_TIMELINE as E } from './style';

const WISP = 'M124 64C121 50 106 45 90 49C62 56 36 72 4 90C36 84 66 84 94 81C113 79 126 74 124 64Z';
const STREAK = 'M2 64L82 58L126 64L82 70Z';
const SHARD = 'M42 34L96 48L84 96L36 80Z';
const FACET = 'M42 34L96 48L64 62Z';
const PUFF: readonly (readonly [number, number, number])[] = [[42, 74, 28], [68, 54, 34], [94, 72, 26], [68, 82, 32]];
const PUFF_LIGHT: readonly (readonly [number, number, number])[] = [[38, 66, 16], [66, 44, 21], [90, 64, 14]];
const DUST = '#8d8ba3';

export interface Swarm {
  sources: SkRect[];
  xforms: SkRSXform[];
  colors: SkColor[];
}

export interface Burst {
  atlas: SkImage;
  wisps: Swarm;
  streaks: Swarm;
  dust: Swarm;
  finale: { wisps: Swarm; streaks: Swarm; dust: Swarm };
  paint: SkPaint;
  glow: SkPaint;
  ring: SkPaint;
  flash: SkPaint;
  field: SkRect;
}

function solid(color: string): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  return paint;
}

function atlasImage(): SkImage | null {
  const surface = Skia.Surface.Make(CELL * 4, CELL);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const white = solid('#ffffff');
  const shade = solid('#b9b9b9');
  const shape = (svg: string, cell: number, paint: SkPaint) => {
    const path = Skia.Path.MakeFromSVGString(svg);
    if (!path) return;
    canvas.save();
    canvas.translate(cell * CELL, 0);
    canvas.drawPath(path, paint);
    canvas.restore();
  };
  shape(WISP, 0, white);
  shape(STREAK, 1, white);
  for (const [x, y, r] of PUFF) canvas.drawCircle(CELL * 2 + x, y, r, shade);
  for (const [x, y, r] of PUFF_LIGHT) canvas.drawCircle(CELL * 2 + x, y, r, white);
  shape(SHARD, 3, shade);
  shape(FACET, 3, white);
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

function swarm(size: number, cell: (i: number) => number, palette: readonly string[]): Swarm {
  return {
    sources: Array.from({ length: size }, (_, i) => Skia.XYWHRect(cell(i) * CELL, 0, CELL, CELL)),
    xforms: Array.from({ length: size }, () => Skia.RSXform(0, 0, 0, 0)),
    colors: Array.from({ length: size }, (_, i) => Skia.Color(palette[i % palette.length])),
  };
}

export function makeBurst(accent: string): Burst | null {
  const atlas = atlasImage();
  if (!atlas) return null;
  const club = [accent, ...QUICK_CARD_BACK_DOTS];
  const bright = club.map((color) => hexMix(color, '#ffffff', 0.55));
  const dusty = club.map((color) => hexMix(color, DUST, 0.4));
  const wisps = (size: number) => swarm(size, () => 0, club);
  const streaks = (size: number) => swarm(size, () => 1, bright);
  const dust = (size: number) => swarm(size, (i) => (i % 3 === 2 ? 3 : 2), dusty);
  const tone = Skia.Color(accent);
  const clear = Skia.Color(accent);
  clear[3] = 0;
  const glow = Skia.Paint();
  glow.setAntiAlias(true);
  glow.setShader(Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 1, [tone, clear], [0, 1], TileMode.Clamp));
  const ring = solid(accent);
  ring.setStyle(PaintStyle.Stroke);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const { particles } = DECK_STYLE;
  return {
    atlas,
    wisps: wisps(particles.wisps),
    streaks: streaks(particles.streaks),
    dust: dust(particles.dust),
    finale: { wisps: wisps(DECK_FINALE.wisps), streaks: streaks(DECK_FINALE.streaks), dust: dust(DECK_FINALE.dust) },
    paint,
    glow,
    ring,
    flash: solid(hexMix(accent, '#ffffff', 0.7)),
    field: Skia.XYWHRect(-2000, -2000, 6000, 6000),
  };
}

export function drawSwarm(canvas: SkCanvas, burst: Burst, swarm: Swarm) {
  'worklet';
  canvas.drawAtlas(burst.atlas, swarm.sources, swarm.xforms, burst.paint, BlendMode.Modulate, swarm.colors);
}

export function drawGlow(canvas: SkCanvas, burst: Burst, x: number, y: number, radius: number, alpha: number) {
  'worklet';
  if (alpha <= 0.002) return;
  burst.glow.setAlphaf(Math.min(1, alpha));
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(radius, radius * 1.15);
  canvas.drawCircle(0, 0, 1, burst.glow);
  canvas.restore();
}

export function drawRing(canvas: SkCanvas, burst: Burst, x: number, y: number, radius: number, stroke: number, alpha: number) {
  'worklet';
  if (alpha <= 0.002) return;
  burst.ring.setAlphaf(Math.min(1, alpha));
  burst.ring.setStrokeWidth(stroke);
  canvas.drawCircle(x, y, radius, burst.ring);
}

export function drawShock(canvas: SkCanvas, burst: Burst, x: number, y: number, unit: number, p: number, alpha: number) {
  'worklet';
  if (p >= 1) return;
  const out = 1 - (1 - p) * (1 - p) * (1 - p);
  drawRing(canvas, burst, x, y, unit * (0.34 + 1.15 * out), 1 + 13 * (1 - p) * (1 - p), alpha * (1 - p));
  drawRing(canvas, burst, x, y, unit * (0.24 + 0.85 * out), 1 + 3 * (1 - p), alpha * 0.6 * (1 - p));
}

export function drawFlash(canvas: SkCanvas, burst: Burst, p: number, alpha: number) {
  'worklet';
  if (p >= 1) return;
  burst.flash.setAlphaf(alpha * (1 - p) * (1 - p));
  canvas.drawRect(burst.field, burst.flash);
}

export function drawUnder(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number) {
  'worklet';
  const { charge, burst: impact, particles } = DECK_STYLE;
  const x = width / 2;
  const y = height / 2;
  if (t < E.burstAt) {
    const built = phase(t, E.chargeAt, E.dealStart - E.chargeAt);
    const gone = 1 - phase(t, E.dealStart, charge.snap);
    drawGlow(canvas, burst, x, y, width * (0.25 + 0.55 * built), built * built * gone * charge.glow);
    return;
  }
  if (t >= E.burstAt + impact.life) return;
  placeDust(burst.dust.xforms, t, E.burstAt, impact.life, x, y, width, height * 0.14, particles.dustSize);
  drawSwarm(canvas, burst, burst.dust);
}

export function drawOver(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number) {
  'worklet';
  const { charge, burst: impact, particles } = DECK_STYLE;
  const x = width / 2;
  const y = height / 2;
  if (t >= E.chargeAt && t < E.dealStart + charge.snap) {
    const built = phase(t, E.chargeAt, E.dealStart - E.chargeAt);
    const gone = 1 - phase(t, E.dealStart, charge.snap);
    const radius = width * (charge.ringFrom + (charge.ringTo - charge.ringFrom) * built * built);
    drawRing(canvas, burst, x, y, radius, 1.5 + 5 * built, built * gone * charge.ring);
    if (t < E.dealStart) {
      placeWisps(burst.wisps.xforms, t, E.chargeAt, E.dealStart, x, y, width * particles.reach, particles.wispSize);
      drawSwarm(canvas, burst, burst.wisps);
    }
    return;
  }
  if (t < E.burstAt || t >= E.burstAt + impact.life) return;
  drawFlash(canvas, burst, phase(t, E.burstAt, impact.flashLife), impact.flash);
  drawShock(canvas, burst, x, y, width, phase(t, E.burstAt, impact.life), impact.ring);
  placeStreaks(burst.streaks.xforms, t, E.burstAt, impact.life, x, y, width * particles.reach, particles.streakSize);
  drawSwarm(canvas, burst, burst.streaks);
}
