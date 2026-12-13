import { BlendMode, PaintStyle, Skia, TileMode, type SkCanvas, type SkColor, type SkImage, type SkPaint, type SkRect, type SkRSXform } from '@shopify/react-native-skia';
import { phase } from './entrance';
import { placeParticles, PARTICLE_CELL as CELL } from './particle-motion';
import { DECK_FINALE, DECK_STYLE, DECK_TIMELINE as E } from './style';

const STAR = 'M32 0C35 23 41 29 64 32C41 35 35 41 32 64C29 41 23 35 0 32C23 29 29 23 32 0Z';

interface Swarm {
  sources: SkRect[];
  xforms: SkRSXform[];
  colors: SkColor[];
}

export interface Burst {
  pops: Swarm;
  confetti: Swarm;
  atlas: SkImage;
  sources: SkRect[];
  xforms: SkRSXform[];
  colors: SkColor[];
  paint: SkPaint;
  glow: SkPaint;
  ring: SkPaint;
}

function atlasImage(): SkImage | null {
  const surface = Skia.Surface.Make(CELL * 3, CELL);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const dot = Skia.Paint();
  dot.setAntiAlias(true);
  dot.setShader(Skia.Shader.MakeRadialGradient({ x: CELL / 2, y: CELL / 2 }, CELL / 2, [Skia.Color('#ffffff'), Skia.Color('rgba(255,255,255,0.75)'), Skia.Color('rgba(255,255,255,0)')], [0, 0.3, 1], TileMode.Clamp));
  canvas.drawCircle(CELL / 2, CELL / 2, CELL / 2, dot);
  const star = Skia.Path.MakeFromSVGString(STAR);
  const ink = Skia.Paint();
  ink.setAntiAlias(true);
  ink.setColor(Skia.Color('#ffffff'));
  if (star) {
    canvas.translate(CELL, 0);
    canvas.drawPath(star, ink);
    canvas.translate(-CELL, 0);
  }
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(CELL * 2 + CELL * 0.22, CELL * 0.06, CELL * 0.56, CELL * 0.88), 7, 7), ink);
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

export function makeBurst(accent: string): Burst | null {
  const atlas = atlasImage();
  if (!atlas) return null;
  const palette = [accent, '#ffffff', '#ffd66b', accent, '#7fe7ff'];
  const count = DECK_STYLE.particles.count;
  const swarm = (size: number, cell: (i: number) => number): Swarm => ({
    sources: Array.from({ length: size }, (_, i) => Skia.XYWHRect(cell(i) * CELL, 0, CELL, CELL)),
    xforms: Array.from({ length: size }, () => Skia.RSXform(0, 0, 0, 0)),
    colors: Array.from({ length: size }, (_, i) => Skia.Color(palette[i % palette.length])),
  });
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const glow = Skia.Paint();
  glow.setAntiAlias(true);
  const tone = Skia.Color(accent);
  const clear = Skia.Color(accent);
  clear[3] = 0;
  glow.setShader(Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 1, [Skia.Color('#ffffff'), tone, clear], [0, 0.35, 1], TileMode.Clamp));
  const ring = Skia.Paint();
  ring.setAntiAlias(true);
  ring.setStyle(PaintStyle.Stroke);
  ring.setColor(tone);
  return {
    atlas,
    ...swarm(count, (i) => (i % 3 === 0 ? 1 : 0)),
    pops: swarm(DECK_FINALE.popCount, (i) => (i % 3 === 0 ? 1 : 0)),
    confetti: swarm(DECK_FINALE.confettiCount, () => 2),
    paint,
    glow,
    ring,
  };
}

export function drawHalo(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number) {
  'worklet';
  const bursting = t >= E.burstAt;
  const charge = phase(t, E.chargeAt, E.dealStart - E.chargeAt);
  const release = 1 - phase(t, E.dealStart, DECK_STYLE.charge.settle);
  const fade = bursting ? 1 - phase(t, E.burstAt, DECK_STYLE.burst.life) : 0;
  const alpha = bursting ? fade * fade * DECK_STYLE.burst.flash : charge * charge * release * DECK_STYLE.charge.glow;
  if (alpha <= 0.002) return;
  const radius = width * (bursting ? 1.05 + 0.5 * (1 - fade) : 0.2 + 0.45 * charge + 0.5 * (1 - release));
  burst.glow.setAlphaf(Math.min(1, alpha));
  canvas.save();
  canvas.translate(width / 2, height / 2);
  canvas.scale(radius, radius * 1.15);
  canvas.drawCircle(0, 0, 1, burst.glow);
  canvas.restore();
}

export function drawSparks(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number) {
  'worklet';
  if (t < E.chargeAt || (t >= E.dealStart && t < E.burstAt) || t >= E.burstAt + DECK_STYLE.burst.life) return;
  if (t >= E.burstAt) {
    const p = phase(t, E.burstAt, DECK_STYLE.burst.life * 0.7);
    if (p < 1) {
      burst.ring.setAlphaf((1 - p) * DECK_STYLE.burst.ring);
      burst.ring.setStrokeWidth(2 + 12 * (1 - p));
      canvas.drawCircle(width / 2, height / 2, width * (0.3 + 1.1 * (1 - (1 - p) * (1 - p))), burst.ring);
    }
  }
  placeParticles(burst.xforms, t, width, height);
  canvas.drawAtlas(burst.atlas, burst.sources, burst.xforms, burst.paint, BlendMode.Modulate, burst.colors);
}
