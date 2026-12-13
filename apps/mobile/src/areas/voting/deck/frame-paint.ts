import { PaintStyle, Skia, TileMode, type SkCanvas } from '@shopify/react-native-skia';
import { hexMix } from '../../../theme/hex';
import { CARD_RATIO, cardEdge, cardRadius } from './geometry';

export interface FrameLook {
  theme: string;
  accent: string;
}

type Ornament = 'stud' | 'deco' | 'screw' | 'pearl' | 'orb' | 'spark';

const ORNAMENTS: Record<string, Ornament> = {
  original: 'stud',
  deluxe: 'deco',
  'retro-tech': 'screw',
  'peaceful-island': 'pearl',
  'luminous-grove': 'orb',
  'cosmic-campfire': 'spark',
};

const GOLD = '#d9ab3f';

function metal(look: FrameLook, gold: boolean) {
  const tone = gold ? GOLD : look.accent;
  return {
    tone,
    light: hexMix(tone, '#ffffff', 0.3),
    mid: hexMix(tone, '#ffffff', 0.85),
    dark: hexMix(tone, '#000000', 0.45),
    deep: hexMix(tone, '#000000', 0.22),
  };
}

function fill(value: string) {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(value));
  return p;
}

function ring(canvas: SkCanvas, width: number, inset: number, stroke: number, value: string) {
  const height = width * CARD_RATIO;
  const radius = Math.max(0, cardRadius(width) - inset);
  const p = fill(value);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(stroke);
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(inset, inset, width - inset * 2, height - inset * 2), radius, radius), p);
}

export function paintFrameBody(canvas: SkCanvas, width: number, look: FrameLook, gold: boolean) {
  const height = width * CARD_RATIO;
  const radius = cardRadius(width);
  const { light, mid, dark, deep } = metal(look, gold);
  const p = fill(mid);
  p.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: 0, y: 0 },
      { x: width, y: height },
      [light, mid, dark, mid, light, deep, mid].map((c) => Skia.Color(c)),
      [0, 0.16, 0.32, 0.5, 0.64, 0.82, 1],
      TileMode.Clamp,
    ),
  );
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius), p);
}

function ornament(canvas: SkCanvas, kind: Ornament, x: number, y: number, size: number, look: FrameLook, gold: boolean) {
  const { light, mid, dark, tone } = metal(look, gold);
  canvas.save();
  canvas.translate(x, y);
  canvas.drawCircle(0, 0.8, size * 1.08, fill('rgba(0,0,0,0.45)'));
  if (kind === 'deco' || kind === 'stud') {
    canvas.rotate(45, 0, 0);
    const half = size * (kind === 'deco' ? 0.95 : 0.8);
    canvas.drawRect(Skia.XYWHRect(-half, -half, half * 2, half * 2), fill(dark));
    canvas.drawRect(Skia.XYWHRect(-half * 0.72, -half * 0.72, half * 1.44, half * 1.44), fill(light));
    canvas.drawRect(Skia.XYWHRect(-half * 0.36, -half * 0.36, half * 0.72, half * 0.72), fill(kind === 'deco' ? dark : mid));
  } else if (kind === 'screw') {
    canvas.drawCircle(0, 0, size, fill(dark));
    canvas.drawCircle(0, 0, size * 0.78, fill(mid));
    canvas.rotate(38, 0, 0);
    canvas.drawRect(Skia.XYWHRect(-size * 0.62, -size * 0.14, size * 1.24, size * 0.28), fill(dark));
  } else if (kind === 'spark') {
    const s = size * 1.25;
    const path = Skia.Path.MakeFromSVGString(`M0 ${-s}C${s * 0.12} ${-s * 0.25} ${s * 0.25} ${-s * 0.12} ${s} 0C${s * 0.25} ${s * 0.12} ${s * 0.12} ${s * 0.25} 0 ${s}C${-s * 0.12} ${s * 0.25} ${-s * 0.25} ${s * 0.12} ${-s} 0C${-s * 0.25} ${-s * 0.12} ${-s * 0.12} ${-s * 0.25} 0 ${-s}Z`);
    canvas.drawCircle(0, 0, size * 0.8, fill(dark));
    if (path) canvas.drawPath(path, fill(light));
  } else {
    canvas.drawCircle(0, 0, size, fill(dark));
    canvas.drawCircle(0, 0, size * 0.74, fill(kind === 'orb' ? tone : light));
    canvas.drawCircle(-size * 0.24, -size * 0.26, size * 0.28, fill('#ffffff'));
  }
  canvas.restore();
}

export function paintFrameDetail(canvas: SkCanvas, width: number, look: FrameLook, gold: boolean) {
  const height = width * CARD_RATIO;
  const edge = cardEdge(width);
  const { light, dark } = metal(look, gold);
  ring(canvas, width, 0.6, 1.2, 'rgba(0,0,0,0.55)');
  ring(canvas, width, 1.9, 1.4, 'rgba(255,255,255,0.75)');
  ring(canvas, width, edge * 0.56, 1.5, dark);
  ring(canvas, width, edge * 0.56 + 1.4, 1, 'rgba(255,255,255,0.6)');
  ring(canvas, width, edge - 1.6, 2.2, 'rgba(0,0,0,0.7)');
  ring(canvas, width, edge + 0.2, 1, light);
  const kind = ORNAMENTS[look.theme] ?? 'stud';
  const size = edge * 0.46;
  const inset = edge * 0.86;
  for (const [x, y] of [[inset, inset], [width - inset, inset], [inset, height - inset], [width - inset, height - inset]]) ornament(canvas, kind, x, y, size, look, gold);
}
