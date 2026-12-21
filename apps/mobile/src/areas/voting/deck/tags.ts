import { PaintStyle, PointMode, Skia, StrokeCap, TileMode, type SkCanvas, type SkPaint, type SkPoint } from '@shopify/react-native-skia';
import { DECK_GLOW, DECK_TAG as T, DECK_TAG_COLORS, deckEdgeGlow, deckGlowLeaving, deckGlowSpot, deckTagArt, deckTagFormed, deckTagGlint, deckTagLit, deckTagHalf, deckTagPixel, deckTagShift, quickVoteLean, type DeckTagArt, type VoteChoice } from '@clube-do-jogo/domain';

const SEAM = 1.04;
const CHOICES: readonly VoteChoice[] = ['would_play', 'would_not_play', 'neutral'];

interface Layers {
  ink: SkPoint[];
  drop: SkPoint[];
  light: SkPoint[];
  tone: SkPoint[];
  lit: SkPoint[];
}

interface TagWord {
  choice: VoteChoice;
  art: DeckTagArt;
  unit: number;
  half: number;
  left: number;
  top: number;
  ink: SkPaint;
  drop: SkPaint;
  light: SkPaint;
  tone: SkPaint;
  lit: SkPaint;
  whole: Layers;
}

export interface DeckTags {
  words: TagWord[];
  glows: { choice: VoteChoice; paint: SkPaint }[];
  screen: { x: number; y: number; width: number; height: number };
}

function dots(color: string, size: number): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeCap(StrokeCap.Square);
  paint.setStrokeWidth(size);
  return paint;
}

function emptyLayers(): Layers {
  'worklet';
  return { ink: [], drop: [], light: [], tone: [], lit: [] };
}

function place(layers: Layers, word: TagWord, x: number, y: number, light: boolean, lit: boolean) {
  'worklet';
  const cx = word.left + (x + 0.5) * word.unit;
  const cy = word.top + (y + 0.5) * word.unit;
  layers.ink.push({ x: cx, y: cy }, { x: cx, y: cy + word.unit });
  layers.drop.push({ x: cx, y: cy + word.unit });
  (lit ? layers.lit : light ? layers.light : layers.tone).push({ x: cx, y: cy });
}

function makeWord(choice: VoteChoice, width: number): TagWord {
  const art = deckTagArt(choice);
  const unit = art.unit * width;
  const colors = DECK_TAG_COLORS[choice];
  const word: TagWord = {
    choice,
    art,
    unit,
    half: deckTagHalf(art) * width,
    left: (-art.columns / 2) * unit,
    top: (-(art.rows + 1) / 2) * unit,
    ink: dots(T.ink, unit * 3),
    drop: dots(colors.drop, unit * SEAM),
    light: dots(colors.light, unit * SEAM),
    tone: dots(colors.tone, unit * SEAM),
    lit: dots('#ffffff', unit * SEAM),
    whole: emptyLayers(),
  };
  for (const pixel of art.pixels) place(word.whole, word, pixel.x, pixel.y, pixel.light, false);
  return word;
}

function glowPaint(choice: VoteChoice, screen: { width: number; height: number }): SkPaint {
  const spot = deckGlowSpot(choice, screen.width, screen.height);
  const color = DECK_TAG_COLORS[choice].glow;
  const paint = Skia.Paint();
  const stretch = Skia.Matrix().translate(spot.x, spot.y).scale(1, spot.ry / spot.rx).translate(-spot.x, -spot.y);
  const colors = DECK_GLOW.alphas.map((share) => {
    const faded = Skia.Color(color);
    faded[3] = share;
    return faded;
  });
  paint.setShader(Skia.Shader.MakeRadialGradient({ x: spot.x, y: spot.y }, spot.rx, colors, [...DECK_GLOW.stops], TileMode.Clamp, stretch));
  return paint;
}

export function makeTags(width: number, screen: { x: number; y: number; width: number; height: number }): DeckTags {
  return {
    words: CHOICES.map((choice) => makeWord(choice, width)),
    glows: CHOICES.map((choice) => ({ choice, paint: glowPaint(choice, screen) })),
    screen,
  };
}

function drawLayers(canvas: SkCanvas, word: TagWord, layers: Layers, opacity: number) {
  'worklet';
  const pairs: [SkPoint[], SkPaint][] = [
    [layers.ink, word.ink],
    [layers.drop, word.drop],
    [layers.light, word.light],
    [layers.tone, word.tone],
    [layers.lit, word.lit],
  ];
  for (const [points, paint] of pairs) {
    if (!points.length) continue;
    paint.setAlphaf(opacity);
    canvas.drawPoints(PointMode.Points, points, paint);
  }
}

function drawWord(canvas: SkCanvas, word: TagWord, lean: number, popping: number, opacity: number, still: boolean) {
  'worklet';
  const glint = still || lean < 1 ? null : deckTagGlint((1 - popping) * T.popMs);
  if (glint === null && (still || deckTagFormed(word.art, lean))) {
    drawLayers(canvas, word, word.whole, still ? lean * opacity : opacity);
    return;
  }
  const layers = emptyLayers();
  for (const pixel of word.art.pixels) {
    const pose = deckTagPixel(pixel, word.choice, lean, still);
    if (pose.shown) place(layers, word, pixel.x + pose.dx, pixel.y + pose.dy, pixel.light, deckTagLit(word.art, pixel, glint));
  }
  drawLayers(canvas, word, layers, opacity);
}

export function drawTags(canvas: SkCanvas, tags: DeckTags, x: number, y: number, width: number, height: number, centre: number, popping: number, opacity: number, still: boolean) {
  'worklet';
  for (const word of tags.words) {
    const lean = quickVoteLean(word.choice, x, y);
    if (lean <= 0) continue;
    canvas.save();
    canvas.translate(width / 2 + deckTagShift(word.choice, x, word.half, { centre, screen: tags.screen.width, card: width }), height * T.centre);
    drawWord(canvas, word, lean, popping, opacity, still);
    canvas.restore();
  }
}

export function drawGlows(canvas: SkCanvas, tags: DeckTags, strength: Record<VoteChoice, number>) {
  'worklet';
  for (const glow of tags.glows) {
    const amount = strength[glow.choice];
    if (amount <= 0) continue;
    glow.paint.setAlphaf(Math.min(1, amount));
    canvas.drawRect(tags.screen, glow.paint);
  }
}

export function glowStrength(tags: DeckTags, x: number, y: number, opacity: number, leaving: boolean, into: Record<VoteChoice, number>) {
  'worklet';
  const fade = leaving ? deckGlowLeaving(x, y, tags.screen.width) : 1;
  for (const choice of CHOICES) into[choice] = Math.max(into[choice], deckEdgeGlow(quickVoteLean(choice, x, y)) * opacity * fade);
}
