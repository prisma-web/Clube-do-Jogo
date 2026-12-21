import {
  BlendMode,
  BlurStyle,
  ClipOp,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TextAlign,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkParagraph,
  type SkRRect,
  type SkShader,
  type SkTypeface,
  type SkTypefaceFontProvider,
} from '@shopify/react-native-skia';
import {
  gameCardFacts,
  QUICK_CARD_BACK,
  QUICK_CARD_BACK_DOTS,
  quickCardFoilRecipe,
  quickCardGenreHue,
  quickCardLayout,
  quickCardStyle,
  quickCardTitle,
  type QuickCardLayout,
  type QuickCardTitleSize,
  type RankingItem,
} from '@clube-do-jogo/domain';
import { cardInk, inkLayer, makeSprite, type CardSprite } from './card-ink';
import { containBox, coverCrop, coverWindow, flowRows, letteringPlan, rowCount, type Box } from './card-layout';
import { foilPlan } from './foil';
import { DECK_STYLE } from './style';
import { paintFrameBody, paintFrameDetail, type FrameLook } from './frame-paint';
import { CARD_RATIO, CARD_ROOM, cardEdge, cardRadius } from './geometry';
import { enamel, genreHsl } from './paint';

export const CARD_FONT = 'Geist';
const TITLE_SIZE: Record<QuickCardTitleSize, number> = { s: 8.2, m: 7, l: 6, xl: 5.1 };
const INK = '#07070d';
const DROP = '#06060b';
const GAMEPAD = Skia.Path.MakeFromSVGString(
  'M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5M6 11h4M8 9v4M15 12h.01M18 10h.01',
);

export function cardAccessibilityLabel(item: RankingItem): string {
  const facts = gameCardFacts(item.game);
  const platforms = facts.platforms.join(', ') + (facts.morePlatforms ? ` e mais ${facts.morePlatforms}` : '');
  return [item.game.title, facts.year, facts.genres.join(', '), platforms, facts.hours ? `${Math.max(1, Math.round(facts.hours))} h` : null].filter(Boolean).join('. ');
}

export interface CardFonts {
  provider: SkTypefaceFontProvider | null;
  black: SkTypeface | null;
}

const color = (value: string) => Skia.Color(value);

function paint(fill?: string): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  if (fill) p.setColor(color(fill));
  return p;
}

function rrect(box: Box, radius: number): SkRRect {
  return Skia.RRectXY(Skia.XYWHRect(box.x, box.y, box.width, box.height), radius, radius);
}

function cssLinear(angle: number, box: Box, stops: readonly (readonly [string, number])[]): SkShader {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const length = Math.abs(box.width * dx) + Math.abs(box.height * dy);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return Skia.Shader.MakeLinearGradient(
    { x: cx - (dx * length) / 2, y: cy - (dy * length) / 2 },
    { x: cx + (dx * length) / 2, y: cy + (dy * length) / 2 },
    stops.map(([c]) => color(c)),
    stops.map(([, at]) => at),
    TileMode.Clamp,
  );
}

function shadow(canvas: SkCanvas, shape: SkRRect, dy: number, blur: number, spread: number, fill: string) {
  const p = paint(fill);
  p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(0.1, blur / 2), true));
  const r = shape.rect;
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(r.x - spread, r.y + dy - spread, r.width + spread * 2, r.height + spread * 2), Math.max(0, shape.rx + spread), Math.max(0, shape.ry + spread)), p);
}

interface TextLook {
  size: number;
  weight: 700 | 800 | 900;
  fill?: string;
  leading?: number;
  spacing?: number;
  align?: TextAlign;
  lines?: number;
  stroke?: number;
  blur?: { color: string; dy: number; radius: number };
}

function paragraph(fonts: CardFonts, text: string, look: TextLook, width: number): SkParagraph {
  const style = {
    fontFamilies: [CARD_FONT],
    fontSize: look.size,
    fontStyle: { weight: look.weight },
    letterSpacing: look.spacing ?? 0,
    heightMultiplier: look.leading ?? 1.25,
    color: color(look.fill ?? '#ffffff'),
    shadows: look.blur ? [{ color: color(look.blur.color), offset: { x: 0, y: look.blur.dy }, blurRadius: look.blur.radius }] : undefined,
  };
  const builder = Skia.ParagraphBuilder.Make({ textAlign: look.align ?? TextAlign.Left, maxLines: look.lines, ellipsis: look.lines ? '…' : undefined }, fonts.provider ?? undefined);
  if (look.stroke) {
    const outline = paint(look.fill ?? INK);
    outline.setStyle(PaintStyle.Stroke);
    outline.setStrokeWidth(look.stroke);
    outline.setStrokeJoin(StrokeJoin.Round);
    builder.pushStyle(style, outline);
  } else {
    builder.pushStyle(style);
  }
  builder.addText(text);
  const built = builder.build();
  built.layout(width);
  return built;
}

class Lettered {
  readonly width: number;
  readonly height: number;
  private readonly left: number;
  private readonly layers: { p: SkParagraph; dy: number }[];

  constructor(fonts: CardFonts, text: string, look: Omit<TextLook, 'stroke' | 'blur' | 'fill'> & { fill?: string; outline?: number }, maxWidth: number) {
    const outline = look.outline ?? 0.07;
    const fill = paragraph(fonts, text, { ...look, fill: look.fill ?? '#ffffff' }, maxWidth);
    this.width = Math.min(maxWidth, Math.ceil(fill.getLongestLine()));
    this.height = fill.getHeight();
    this.left = look.align === TextAlign.Center ? Math.min(...fill.getLineMetrics().map((line) => line.left)) : 0;
    if (outline === 0) {
      const glow = paragraph(fonts, text, { ...look, fill: look.fill ?? '#ffffff', blur: { color: 'rgba(0,0,0,0.6)', dy: look.size * 0.1, radius: look.size * 0.3 } }, maxWidth);
      this.layers = [{ p: glow, dy: 0 }];
      return;
    }
    const d = Math.max(0.6, look.size * outline);
    this.layers = [
      { p: paragraph(fonts, text, { ...look, fill: DROP, blur: { color: 'rgba(0,0,0,0.62)', dy: look.size * 0.08, radius: look.size * 0.4 } }, maxWidth), dy: look.size * 0.075 + d * 0.5 },
      { p: paragraph(fonts, text, { ...look, fill: INK, stroke: d * 2 }, maxWidth), dy: 0 },
      { p: fill, dy: 0 },
    ];
  }

  draw(canvas: SkCanvas, x: number, y: number) {
    for (const layer of this.layers) layer.p.paint(canvas, x - this.left, y + layer.dy);
  }
}

function drawCover(canvas: SkCanvas, image: SkImage, box: Box, at?: { x: number; y: number }, p: SkPaint = paint()) {
  const src = coverCrop(image.width(), image.height(), box, at);
  canvas.drawImageRectOptions(image, Skia.XYWHRect(src.x, src.y, src.width, src.height), Skia.XYWHRect(box.x, box.y, box.width, box.height), FilterMode.Linear, MipmapMode.Linear, p);
}

function blurredCover(image: SkImage, box: Box, blur: number, px: number): SkImage | null {
  const shrink = 8;
  const w = Math.max(8, Math.round((box.width * px) / shrink));
  const h = Math.max(8, Math.round((box.height * px) / shrink));
  const surface = Skia.Surface.Make(w, h);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const p = paint();
  p.setImageFilter(Skia.ImageFilter.MakeBlur((blur * px) / shrink / 2, (blur * px) / shrink / 2, TileMode.Clamp, null));
  const s = 0.72;
  const sat = 1.5;
  const lr = 0.2126 * (1 - sat);
  const lg = 0.7152 * (1 - sat);
  const lb = 0.0722 * (1 - sat);
  p.setColorFilter(Skia.ColorFilter.MakeMatrix([(lr + sat) * s, lg * s, lb * s, 0, 0, lr * s, (lg + sat) * s, lb * s, 0, 0, lr * s, lg * s, (lb + sat) * s, 0, 0, 0, 0, 0, 1, 0]));
  canvas.save();
  canvas.translate(w / 2, h / 2);
  canvas.scale(1.3, 1.3);
  canvas.translate(-w / 2, -h / 2);
  drawCover(canvas, image, { x: 0, y: 0, width: w, height: h }, undefined, p);
  canvas.restore();
  const snap = surface.makeImageSnapshot();
  surface.dispose();
  return snap;
}

function surfaceFor(width: number, height: number, px: number) {
  const surface = Skia.Surface.Make(Math.ceil(width * px), Math.ceil(height * px));
  if (!surface) throw new Error('card surface');
  const canvas = surface.getCanvas();
  canvas.scale(px, px);
  return { surface, canvas };
}

function snapshot(surface: ReturnType<typeof surfaceFor>['surface']): SkImage {
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

function shellShadow(canvas: SkCanvas, outer: SkRRect) {
  shadow(canvas, outer, 9, 24, -7, 'rgba(0,0,0,0.75)');
  shadow(canvas, outer, 2, 5, 0, 'rgba(0,0,0,0.45)');
}

function paintBase(item: RankingItem, cover: SkImage | null, layout: QuickCardLayout, width: number, px: number, look: FrameLook): SkImage {
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const radius = cardRadius(width);
  const { surface, canvas } = surfaceFor(width + CARD_ROOM * 2, height + CARD_ROOM * 2, px);
  canvas.translate(CARD_ROOM, CARD_ROOM);
  const outer = rrect({ x: 0, y: 0, width, height }, radius);
  shellShadow(canvas, outer);
  paintFrameBody(canvas, width, look, quickCardFoilRecipe(quickCardStyle(item.game.id).foil, quickCardStyle(item.game.id).seed).gold);
  const edge = cardEdge(width);
  const faceBox = { x: edge, y: edge, width: width - edge * 2, height: height - edge * 2 };
  const face = rrect(faceBox, radius - edge);
  canvas.save();
  canvas.clipRRect(face, ClipOp.Intersect, true);
  canvas.drawRRect(face, paint('#0c0c11'));
  const hue = quickCardStyle(item.game.id).hue;
  const shade = (stops: readonly (readonly [string, number])[]) => {
    const p = paint();
    p.setShader(cssLinear(180, faceBox, stops));
    canvas.drawRect(Skia.XYWHRect(faceBox.x, faceBox.y, faceBox.width, faceBox.height), p);
  };
  const SHADE = [['rgba(4,4,10,0.52)', 0], ['rgba(4,4,10,0.18)', 0.15], ['rgba(4,4,10,0)', 0.27], ['rgba(4,4,10,0)', 0.58], ['rgba(4,4,10,0.36)', 0.75], ['rgba(4,4,10,0.74)', 1]] as const;
  if (!cover) {
    const base = paint();
    base.setShader(cssLinear(165, faceBox, [[genreHsl(hue, 40, 22), 0], [genreHsl(hue, 45, 8), 1]]));
    canvas.drawRect(Skia.XYWHRect(faceBox.x, faceBox.y, faceBox.width, faceBox.height), base);
    const glow = paint();
    const cx = faceBox.x + faceBox.width * 0.3;
    const cy = faceBox.y + faceBox.height * 0.2;
    const far = Math.hypot(Math.max(cx - faceBox.x, faceBox.x + faceBox.width - cx), Math.max(cy - faceBox.y, faceBox.y + faceBox.height - cy));
    glow.setShader(Skia.Shader.MakeRadialGradient({ x: cx, y: cy }, far * 0.7, [color(genreHsl(hue, 70, 45, 0.75)), color('rgba(0,0,0,0)')], [0, 1], TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(faceBox.x, faceBox.y, faceBox.width, faceBox.height), glow);
    shade(SHADE);
  } else if (layout === 'full') {
    drawCover(canvas, cover, faceBox, { x: 0.5, y: 0.4 });
    shade(SHADE);
  } else {
    const blurred = blurredCover(cover, faceBox, unit * 5, px);
    if (blurred) {
      canvas.drawImageRectOptions(blurred, Skia.XYWHRect(0, 0, blurred.width(), blurred.height()), Skia.XYWHRect(faceBox.x, faceBox.y, faceBox.width, faceBox.height), FilterMode.Linear, MipmapMode.None, paint());
      blurred.dispose();
    }
    shade([['rgba(4,4,8,0.55)', 0], ['rgba(4,4,8,0.28)', 0.22], ['rgba(4,4,8,0.2)', 0.5], ['rgba(4,4,8,0.6)', 0.76], ['rgba(4,4,8,0.8)', 1]]);
  }
  canvas.restore();
  return snapshot(surface);
}

function letter(fonts: CardFonts, item: RankingItem, width: number) {
  const unit = width / 100;
  return new Lettered(fonts, item.game.title.trim().charAt(0).toUpperCase() || '?', { size: unit * 40, weight: 900, leading: 1.1, fill: 'rgba(255,255,255,0.22)', outline: 0, align: TextAlign.Center }, width);
}

function drawYearGem(canvas: SkCanvas, fonts: CardFonts, year: number, hue: number, gold: boolean, unit: number, right: number, top: number): number {
  const label = new Lettered(fonts, String(year), { size: unit * 5.5, weight: 900, leading: 1, align: TextAlign.Center }, unit * 40);
  const w = Math.max(unit * 20.5, label.width + unit * 7.2);
  const h = unit * 10;
  const box = { x: right - w, y: top + unit * 0.3, width: w, height: h };
  const hex = (inset: number) => {
    const pts = inset ? [[15.6, 3], [84.4, 3], [98, 50], [84.4, 97], [15.6, 97], [2, 50]] : [[15, 0], [85, 0], [100, 50], [85, 100], [15, 100], [0, 50]];
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${box.x + (x / 100) * box.width} ${box.y + (y / 100) * box.height}`).join(' ');
    return Skia.Path.MakeFromSVGString(`${d} Z`);
  };
  const outer = hex(0);
  const inner = hex(1);
  const drop = paint('rgba(0,0,0,0.35)');
  drop.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, unit * 0.55, true));
  if (!outer || !inner) return w;
  canvas.save();
  canvas.translate(0, unit * 0.9);
  canvas.drawPath(outer, drop);
  canvas.restore();
  const rim = paint();
  const rimColors = gold ? ['#fff6cf', '#c9962e', '#ffefb0', '#8a5f17', '#e8c164'] : ['#fdfdff', '#a7adba', '#f2f4f9', '#767d8b', '#dadee7'];
  rim.setShader(Skia.Shader.MakeLinearGradient({ x: box.x + box.width * 0.33, y: box.y }, { x: box.x + box.width * 0.67, y: box.y + box.height }, rimColors.map(color), [0, 0.28, 0.5, 0.76, 1], TileMode.Clamp));
  canvas.drawPath(outer, rim);
  const colors = enamel(hue, gold);
  const fill = paint();
  const local = Skia.Matrix().translate(box.x + box.width / 2, box.y).scale(box.width / 100, box.height / 100).scale(1, 95 / 60).translate(-(box.x + box.width / 2), -box.y);
  fill.setShader(Skia.Shader.MakeRadialGradient({ x: box.x + box.width / 2, y: box.y }, 60, [color(colors.hi), color(colors.lo), color(colors.lo)], [0, 0.72, 1], TileMode.Clamp, local));
  canvas.drawPath(inner, fill);
  const shine = paint();
  shine.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: box.y }, { x: 0, y: box.y + box.height }, [color('rgba(255,255,255,0.3)'), color('rgba(255,255,255,0.08)'), color('rgba(255,255,255,0)')], [0, 0.4, 0.52], TileMode.Clamp));
  canvas.drawPath(inner, shine);
  label.draw(canvas, box.x + (box.width - label.width) / 2, box.y + (box.height - label.height) / 2);
  return w;
}

function genreTag(canvas: SkCanvas, genre: string, unit: number, x: number, y: number, label: SkParagraph, width: number) {
  const hue = quickCardGenreHue(genre);
  const h = unit * 6;
  canvas.save();
  canvas.translate(x + width / 2, y + h / 2);
  canvas.skew(Math.tan((12 * Math.PI) / 180), 0);
  canvas.translate(-width / 2, -h / 2);
  const box = { x: 0, y: 0, width, height: h };
  const pill = rrect(box, unit * 0.9);
  shadow(canvas, pill, unit * 0.9, unit * 1.8, -unit * 0.3, 'rgba(0,0,0,0.65)');
  const ring = paint('rgba(0,0,0,0.6)');
  canvas.drawRRect(rrect({ x: -1, y: -1, width: width + 2, height: h + 2 }, unit * 0.9 + 1), ring);
  const body = paint();
  body.setShader(cssLinear(180, box, [[genreHsl(hue, 74, 54), 0], [genreHsl(hue, 70, 40), 0.52], [genreHsl(hue, 76, 27), 1]]));
  canvas.drawRRect(pill, body);
  const sheen = paint();
  sheen.setShader(cssLinear(100, box, [['rgba(255,255,255,0)', 0.22], ['rgba(255,255,255,0.26)', 0.36], ['rgba(255,255,255,0)', 0.5]]));
  canvas.drawRRect(pill, sheen);
  canvas.save();
  canvas.clipRRect(pill, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, 1), paint(genreHsl(hue, 100, 84, 0.9)));
  canvas.drawRect(Skia.XYWHRect(0, h - 1, width, 1), paint('rgba(0,0,0,0.35)'));
  canvas.restore();
  canvas.restore();
  label.paint(canvas, x + unit * 2.8, y + unit * 1.25);
}

function paintOver(fonts: CardFonts, item: RankingItem, cover: SkImage | null, layout: QuickCardLayout, width: number, px: number, look: FrameLook): SkImage {
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const radius = cardRadius(width);
  const style = quickCardStyle(item.game.id);
  const gold = quickCardFoilRecipe(style.foil, style.seed).gold;
  const facts = gameCardFacts(item.game);
  const edge = cardEdge(width);
  const glass = { width: width - edge * 2, height: height - edge * 2 };
  const { surface, canvas } = surfaceFor(width, height, px);
  paintFrameDetail(canvas, width, look, gold);
  canvas.translate(edge, edge);
  const glassShape = rrect({ x: 0, y: 0, ...glass }, radius - edge);
  canvas.save();
  canvas.clipRRect(glassShape, ClipOp.Intersect, true);

  const gemWidth = facts.year !== null ? Math.max(unit * 20.5, unit * 7.2 + unit * 5.5 * 2.4) : 0;
  const title = quickCardTitle(item.game.title);
  const titleSize = unit * TITLE_SIZE[title.size];
  const titleWidth = glass.width - unit * 5 - unit * 4.2 - (gemWidth ? gemWidth + unit * 3.2 : 0);
  const titleText = new Lettered(fonts, title.text, { size: titleSize, weight: 900, leading: title.size === 'xl' ? 1.07 : 1.04, spacing: -0.4, fill: gold ? '#fff1c4' : '#ffffff', outline: 0 }, titleWidth);

  const inner = glass.width - unit * 5 - unit * 4.2;
  const genreLabels = facts.genres.map((genre) => paragraph(fonts, genre, { size: unit * 3.4, weight: 800, leading: 1, spacing: 0.2, lines: 1, blur: { color: 'rgba(0,0,0,0.5)', dy: unit * 0.3, radius: 0.1 } }, inner - unit * 6.4));
  const genreWidths = genreLabels.map((p) => Math.min(inner - unit * 0.8, Math.ceil(p.getLongestLine()) + unit * 5.6));
  const genreFlow = flowRows(genreWidths, inner - unit * 0.8, unit * 2.4);

  const platformTexts = facts.platforms.map((platform) => new Lettered(fonts, platform.toUpperCase(), { size: unit * 3.3, weight: 800, spacing: 1, lines: 1 }, inner));
  const coin = facts.morePlatforms ? paragraph(fonts, `+${facts.morePlatforms}`, { size: unit * 3.1, weight: 900, leading: 1, fill: '#14151c' }, inner) : null;
  const sep = unit * 1.1 + unit * 1.9;
  const consoleWidths = [unit * 4.6, ...platformTexts.map((text, index) => text.width + (index > 0 ? sep : 0)), ...(coin ? [Math.ceil(coin.getLongestLine()) + unit * 3.4] : [])];
  const consoleFlow = facts.platforms.length ? flowRows(consoleWidths, inner, unit * 1.9) : [];
  const hours = facts.hours ? Math.max(1, Math.round(facts.hours)) : null;
  const hoursText = hours ? new Lettered(fonts, `${hours} h`, { size: unit * 3.3, weight: 800, spacing: 1 }, inner) : null;

  const plan = letteringPlan(glass, unit, { titleHeight: titleText.height, gem: facts.year !== null, genreRows: rowCount(genreFlow), consoleRows: rowCount(consoleFlow), hours: !!hoursText });

  if (layout !== 'full' && cover) {
    const ratio = cover.width() / cover.height();
    const win = coverWindow(plan.stage, ratio);
    const bleed = layout === 'bleed';
    const r = bleed ? 0 : unit * 2.6;
    const reflect = Skia.XYWHRect(win.x, win.y + win.height, win.width, win.height * 0.42);
    canvas.saveLayer(undefined, reflect);
    canvas.save();
    canvas.translate(0, (win.y + win.height) * 2);
    canvas.scale(1, -1);
    drawCover(canvas, cover, win);
    canvas.restore();
    const fade = paint();
    fade.setBlendMode(BlendMode.DstIn);
    fade.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: reflect.y }, { x: 0, y: reflect.y + reflect.height }, [color('rgba(0,0,0,0.34)'), color('rgba(0,0,0,0.13)'), color('rgba(0,0,0,0)')], [0, 0.33, 1], TileMode.Clamp));
    canvas.drawRect(reflect, fade);
    canvas.restore();
    const shape = rrect(win, r);
    if (bleed) shadow(canvas, shape, unit * 2.5, unit * 6, -unit * 2, 'rgba(0,0,0,0.8)');
    else {
      shadow(canvas, shape, unit * 2.5, unit * 6, -unit * 1.5, 'rgba(0,0,0,0.85)');
      canvas.drawRRect(rrect({ x: win.x - 1, y: win.y - 1, width: win.width + 2, height: win.height + 2 }, r + 1), paint('rgba(255,255,255,0.28)'));
    }
    canvas.save();
    canvas.clipRRect(shape, ClipOp.Intersect, true);
    drawCover(canvas, cover, win);
    canvas.restore();
    if (bleed) {
      for (const y of [win.y, win.y + win.height - 1]) {
        const line = paint();
        line.setShader(Skia.Shader.MakeLinearGradient({ x: win.x, y }, { x: win.x + win.width, y }, [color('rgba(255,255,255,0.05)'), color('rgba(255,255,255,0.7)'), color('rgba(255,255,255,0.05)')], [0, 0.5, 1], TileMode.Clamp));
        canvas.drawRect(Skia.XYWHRect(win.x, y, win.width, 1), line);
      }
    }
  } else if (!cover) {
    const big = letter(fonts, item, glass.width);
    big.draw(canvas, (glass.width - big.width) / 2, (glass.height - big.height) / 2);
  }

  titleText.draw(canvas, unit * 5, unit * 4.4);
  if (facts.year !== null) drawYearGem(canvas, fonts, facts.year, style.hue, gold, unit, glass.width - unit * 4.2, unit * 4.4);

  let y = plan.bottom;
  const left = unit * 5;
  if (genreFlow.length) {
    for (const entry of genreFlow) genreTag(canvas, facts.genres[entry.index], unit, left + unit * 0.8 + entry.x, y + entry.row * unit * 7.8, genreLabels[entry.index], genreWidths[entry.index]);
    y += rowCount(genreFlow) * unit * 6 + (rowCount(genreFlow) - 1) * unit * 1.8 + unit * 2.6;
  }
  if (consoleFlow.length) {
    const rowH = unit * 4.6;
    for (const entry of consoleFlow) {
      const x = left + entry.x;
      const top = y + entry.row * (rowH + unit);
      if (entry.index === 0) {
        canvas.save();
        canvas.translate(x, top);
        canvas.scale((unit * 4.6) / 24, (unit * 4.6) / 24);
        const stroke = paint('#ffffff');
        stroke.setStyle(PaintStyle.Stroke);
        stroke.setStrokeWidth(2.2);
        stroke.setStrokeCap(StrokeCap.Round);
        stroke.setStrokeJoin(StrokeJoin.Round);
        if (GAMEPAD) {
          const dropPaint = paint('#000000');
          dropPaint.setStyle(PaintStyle.Stroke);
          dropPaint.setStrokeWidth(2.2);
          dropPaint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 1, true));
          canvas.save();
          canvas.translate(0, 1);
          canvas.drawPath(GAMEPAD, dropPaint);
          canvas.restore();
          canvas.drawPath(GAMEPAD, stroke);
        }
        canvas.restore();
        continue;
      }
      const platform = entry.index - 1;
      if (platform < platformTexts.length) {
        const text = platformTexts[platform];
        let tx = x;
        const startsRow = consoleFlow[entry.index - 1]?.row !== entry.row;
        if (platform > 0) {
          if (!startsRow) {
            const s = unit * 1.1;
            canvas.save();
            canvas.translate(x + s / 2, top + rowH / 2);
            canvas.rotate(45, 0, 0);
            canvas.drawRect(Skia.XYWHRect(-s / 2 - unit * 0.32, -s / 2 - unit * 0.32, s + unit * 0.64, s + unit * 0.64), paint('rgba(0,0,0,0.6)'));
            const diamond = paint();
            diamond.setShader(Skia.Shader.MakeLinearGradient({ x: -s / 2, y: -s / 2 }, { x: s / 2, y: s / 2 }, [color('#ffffff'), color('#8e97aa')], [0, 1], TileMode.Clamp));
            canvas.drawRect(Skia.XYWHRect(-s / 2, -s / 2, s, s), diamond);
            canvas.restore();
          }
          tx += sep;
        }
        text.draw(canvas, tx, top + (rowH - text.height) / 2);
        continue;
      }
      if (coin) {
        const w = consoleWidths[entry.index];
        const h = unit * 3.1 + unit * 1.5;
        const box = { x, y: top + (rowH - h) / 2, width: w, height: h };
        const shape = rrect(box, h / 2);
        shadow(canvas, shape, unit * 0.6, unit * 1.2, 0, 'rgba(0,0,0,0.5)');
        canvas.drawRRect(rrect({ x: box.x - 1, y: box.y - 1, width: w + 2, height: h + 2 }, h / 2 + 1), paint('rgba(0,0,0,0.6)'));
        const fillCoin = paint();
        fillCoin.setShader(cssLinear(180, box, gold ? [['#fff6d2', 0], ['#d8a943', 0.55], ['#fbe7a6', 1]] : [['#ffffff', 0], ['#c3c9d4', 0.52], ['#eef1f6', 1]]));
        canvas.drawRRect(shape, fillCoin);
        coin.paint(canvas, box.x + unit * 1.7, box.y + unit * 0.7);
      }
    }
    y += rowCount(consoleFlow) * rowH + (rowCount(consoleFlow) - 1) * unit + unit * 2.6;
  }
  if (hoursText) hoursText.draw(canvas, left, y);
  canvas.restore();

  const rim = paint('rgba(255,255,255,0.09)');
  rim.setStyle(PaintStyle.Stroke);
  rim.setStrokeWidth(1);
  canvas.drawRRect(rrect({ x: 0.5, y: 0.5, width: glass.width - 1, height: glass.height - 1 }, radius - edge - 0.5), rim);
  canvas.save();
  canvas.clipRRect(glassShape, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(0, 0, glass.width, 1), paint('rgba(255,255,255,0.16)'));
  canvas.restore();
  return snapshot(surface);
}

export function coverLayout(cover: SkImage | null): QuickCardLayout {
  return cover ? quickCardLayout(cover.width() / cover.height()) : 'full';
}

export function paintCardBase(item: RankingItem, cover: SkImage | null, width: number, px: number, look: FrameLook): SkImage {
  return paintBase(item, cover, coverLayout(cover), width, px, look);
}

export function paintCardOver(fonts: CardFonts, item: RankingItem, cover: SkImage | null, width: number, px: number, look: FrameLook): SkImage {
  return paintOver(fonts, item, cover, coverLayout(cover), width, px, look);
}

export function cardSprite(item: RankingItem, cover: SkImage | null, base: SkImage, over: SkImage, width: number): CardSprite {
  return makeSprite(base, over, cardInk(item.game.id, width), coverLayout(cover) === 'full' && !!cover);
}

export function paintCardBack(fonts: CardFonts, art: SkImage | null, mark: SkImage | null, width: number, px: number, look: FrameLook): SkImage {
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const radius = cardRadius(width);
  const { surface, canvas } = surfaceFor(width + CARD_ROOM * 2, height + CARD_ROOM * 2, px);
  canvas.translate(CARD_ROOM, CARD_ROOM);
  const outer = rrect({ x: 0, y: 0, width, height }, radius);
  shellShadow(canvas, outer);
  paintFrameBody(canvas, width, look, false);
  const holo = inkLayer(foilPlan(QUICK_CARD_BACK.edge, { x: -width / 2, y: -height / 2, width: width * 2, height: height * 2 }, false));
  holo.paint.setAlphaf(holo.o0 * DECK_STYLE.frame.holo);
  holo.paint.setBlendMode(BlendMode.SrcOver);
  canvas.save();
  canvas.clipRRect(outer, ClipOp.Intersect, true);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), holo.paint);
  canvas.restore();
  const edge = cardEdge(width);
  const faceBox = { x: edge, y: edge, width: width - edge * 2, height: height - edge * 2 };
  const face = rrect(faceBox, radius - edge);
  canvas.save();
  canvas.clipRRect(face, ClipOp.Intersect, true);
  canvas.drawRRect(face, paint('#0c0c11'));
  if (art) canvas.drawImageRectOptions(art, Skia.XYWHRect(0, 0, art.width(), art.height()), Skia.XYWHRect(faceBox.x, faceBox.y, faceBox.width, faceBox.height), FilterMode.Linear, MipmapMode.Linear, paint());
  const frame = { x: faceBox.x + unit * 4.4, y: faceBox.y + unit * 4.4, width: faceBox.width - unit * 8.8, height: faceBox.height - unit * 8.8 };
  const ring = (box: Box, r: number, stroke: number, fill: string) => {
    const p = paint(fill);
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(stroke);
    canvas.drawRRect(rrect({ x: box.x + stroke / 2, y: box.y + stroke / 2, width: box.width - stroke, height: box.height - stroke }, r), p);
  };
  ring({ x: frame.x - 1, y: frame.y - 1, width: frame.width + 2, height: frame.height + 2 }, unit * 3 + 1, 1, 'rgba(0,0,0,0.3)');
  ring(frame, unit * 3, unit * 0.9, 'rgba(0,0,0,0.12)');
  ring(frame, unit * 3, 1, 'rgba(255,255,255,0.26)');
  if (mark) {
    const size = unit * 56;
    const box = containBox(mark.width(), mark.height(), { x: faceBox.x + (faceBox.width - size) / 2, y: height * 0.43 - size / 2, width: size, height: size });
    canvas.drawImageRectOptions(mark, Skia.XYWHRect(0, 0, mark.width(), mark.height()), Skia.XYWHRect(box.x, box.y, box.width, box.height), FilterMode.Linear, MipmapMode.Linear, paint());
  }
  const word = paragraph(fonts, 'CLUBE DO JOGO', { size: unit * 3.9, weight: 800, leading: 4.6 / 3.9, spacing: unit * 1.64, fill: '#f1f2f9', blur: { color: 'rgba(10,9,20,0.85)', dy: unit * 0.47, radius: 0.1 } }, width);
  const wordWidth = Math.ceil(word.getLongestLine());
  const rule = unit * 7;
  const gap = unit * 2.4;
  const total = rule * 2 + gap * 2 + wordWidth;
  const wy = height - height * 0.155 - word.getHeight();
  let wx = (width - total) / 2;
  const rulePaint = (from: number, to: number) => {
    const p = paint();
    p.setShader(Skia.Shader.MakeLinearGradient({ x: from, y: 0 }, { x: to, y: 0 }, [color('rgba(255,255,255,0)'), color('rgba(255,255,255,0.7)')], [0, 1], TileMode.Clamp));
    return p;
  };
  canvas.drawRect(Skia.XYWHRect(wx, wy + word.getHeight() / 2, rule, 1), rulePaint(wx, wx + rule));
  wx += rule + gap;
  word.paint(canvas, wx + unit * 1.64 / 2, wy);
  wx += wordWidth + gap;
  canvas.drawRect(Skia.XYWHRect(wx, wy + word.getHeight() / 2, rule, 1), rulePaint(wx + rule, wx));
  const dot = unit * 1.5;
  const dotsWidth = QUICK_CARD_BACK_DOTS.length * dot + (QUICK_CARD_BACK_DOTS.length - 1) * unit * 1.6;
  QUICK_CARD_BACK_DOTS.forEach((fill, index) => {
    const cx = (width - dotsWidth) / 2 + index * (dot + unit * 1.6) + dot / 2;
    const cy = height - height * 0.096 - dot / 2;
    const glow = paint(fill);
    glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, unit * 0.4, true));
    canvas.drawCircle(cx, cy, dot / 2 + unit * 0.4, glow);
    canvas.drawCircle(cx, cy, dot / 2, paint(fill));
  });
  canvas.restore();
  paintFrameDetail(canvas, width, look, false);
  return snapshot(surface);
}
