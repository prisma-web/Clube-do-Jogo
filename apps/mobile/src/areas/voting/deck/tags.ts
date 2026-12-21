import { BlendMode, ClipOp, PaintStyle, Skia, StrokeJoin, TileMode, type SkCanvas, type SkPaint, type SkPath, type SkRect, type SkRRect, type SkTypeface } from '@shopify/react-native-skia';
import { DECK_TAG as T, DECK_TAG_POP, DECK_TAG_RAYS, deckTagLetter, deckTagLine, deckTagRays, deckTagScale, deckTagShift, deckTagSkew, quickVoteLean, voteChoiceLabels, type VoteChoice } from '@clube-do-jogo/domain';
import { alpha, mix } from '../tone';
import { cardRadius } from './geometry';

interface TagWord {
  choice: VoteChoice;
  letters: { path: SkPath; x: number }[];
  scale: number;
  skew: number;
  fill: SkPaint;
  wash: SkPaint;
  rays: { path: SkPath; paint: SkPaint }[];
}

export interface DeckTags {
  words: TagWord[];
  outline: SkPaint;
  shade: SkPaint;
  bar: SkPaint;
  drop: number;
  card: SkRRect;
  line: { box: SkRect; edge: SkRect; gap: number };
}

const CHOICES: readonly VoteChoice[] = ['would_play', 'would_not_play', 'neutral'];

function solid(color: string): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  return paint;
}

function wordLetters(face: SkTypeface, word: string, width: number) {
  const size = width * T.size;
  const font = Skia.Font(face, size);
  const advances = font.getGlyphWidths(font.getGlyphIDs(word)).map((advance) => advance + size * T.spacing);
  const { ascent, descent } = font.getMetrics();
  const baseline = -(ascent + descent) / 2;
  let left = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
  return [...word].flatMap((letter, i) => {
    const path = Skia.Path.MakeFromText(letter, -advances[i] / 2, baseline, font);
    const x = left + advances[i] / 2;
    left += advances[i];
    return path ? { path, x } : [];
  });
}

function rayPath(light: boolean, width: number): SkPath {
  const builder = Skia.PathBuilder.Make();
  for (const ray of DECK_TAG_RAYS) {
    if (ray.light !== light) continue;
    const [a, b, c] = ray.points;
    builder.moveTo(a[0] * width, a[1] * width).lineTo(b[0] * width, b[1] * width).lineTo(c[0] * width, c[1] * width).close();
  }
  return builder.build();
}

function washPaint(choice: VoteChoice, tone: string, width: number): SkPaint {
  if (choice === 'neutral') {
    const paint = solid(T.wash);
    paint.setBlendMode(BlendMode.Saturation);
    return paint;
  }
  const paint = solid(tone);
  const [from, to] = choice === 'would_play' ? [width, width * (1 - T.edgeReach)] : [0, width * T.edgeReach];
  paint.setShader(Skia.Shader.MakeLinearGradient({ x: from, y: 0 }, { x: to, y: 0 }, [Skia.Color(alpha(tone, 0.8)), Skia.Color(alpha(tone, 0))], [0, 1], TileMode.Clamp));
  return paint;
}

export function makeTags(face: SkTypeface, width: number, height: number, tones: Record<'positive' | 'negative', string>): DeckTags {
  const outline = solid(T.ink);
  outline.setStyle(PaintStyle.Stroke);
  outline.setStrokeWidth(width * T.outline);
  outline.setStrokeJoin(StrokeJoin.Round);
  const colors: Record<VoteChoice, string> = { would_play: tones.positive, would_not_play: tones.negative, neutral: T.calm };
  const line = { x: (-width * T.lineWidth) / 2, y: (-width * T.lineHeight) / 2, width: width * T.lineWidth, height: width * T.lineHeight };
  const edge = width * T.lineEdge;
  return {
    words: CHOICES.map((choice) => {
      const word = voteChoiceLabels[choice].toUpperCase();
      const tone = colors[choice];
      return {
        choice,
        letters: wordLetters(face, word, width),
        scale: deckTagScale(choice, word.length),
        skew: Math.tan((deckTagSkew(choice) * Math.PI) / 180),
        fill: solid(tone),
        wash: washPaint(choice, tone, width),
        rays: choice === 'neutral' ? [] : [true, false].map((light) => ({ path: rayPath(light, width), paint: solid(light ? mix(tone, '#ffffff', T.light) : tone) })),
      };
    }),
    outline,
    shade: solid(T.ink),
    bar: solid(T.calm),
    drop: width * T.drop,
    card: Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), cardRadius(width), cardRadius(width)),
    line: { box: line, edge: { x: line.x - edge, y: line.y - edge, width: line.width + edge * 2, height: line.height + edge * 2 }, gap: width * T.lineGap },
  };
}

function drawWord(canvas: SkCanvas, tags: DeckTags, word: TagWord, lean: number, pop: number, opacity: number, still: boolean, width: number) {
  'worklet';
  const count = word.letters.length;
  canvas.scale(word.scale, word.scale);
  canvas.skew(word.skew, 0);
  for (let i = 0; i < count; i++) {
    const pose = deckTagLetter(word.choice, i, count, lean, still);
    const seen = pose.alpha * opacity;
    if (seen <= 0) continue;
    const size = pose.scale * (word.choice === 'neutral' ? 1 : 1 + DECK_TAG_POP.letter * pop);
    const { path, x } = word.letters[i];
    canvas.save();
    canvas.translate(x + pose.x * width, pose.y * width);
    canvas.scale(size, size);
    for (const paint of [tags.outline, tags.shade, word.fill]) paint.setAlphaf(seen);
    canvas.save();
    canvas.translate(0, tags.drop);
    canvas.drawPath(path, tags.outline);
    canvas.drawPath(path, tags.shade);
    canvas.restore();
    canvas.drawPath(path, tags.outline);
    canvas.drawPath(path, word.fill);
    canvas.restore();
  }
}

export function drawTags(canvas: SkCanvas, tags: DeckTags, x: number, y: number, width: number, height: number, popping: number, opacity: number, still: boolean) {
  'worklet';
  for (const word of tags.words) {
    const lean = quickVoteLean(word.choice, x, y);
    if (lean <= 0) continue;
    const calm = word.choice === 'neutral';
    const pop = still || lean < 1 ? 0 : popping;
    canvas.save();
    canvas.clipRRect(tags.card, ClipOp.Intersect, true);
    word.wash.setAlphaf((calm ? T.washAlpha : T.edgeAlpha) * lean * opacity);
    canvas.drawRRect(tags.card, word.wash);
    canvas.translate(width * (0.5 + deckTagShift(word.choice, lean)), height * T.centre);
    if (calm) {
      const line = deckTagLine(lean, still);
      for (const side of [-1, 1]) {
        canvas.save();
        canvas.translate(0, side * tags.line.gap);
        canvas.scale(line.scale, 1);
        tags.shade.setAlphaf(line.alpha * opacity);
        tags.bar.setAlphaf(line.alpha * opacity);
        canvas.drawRect(tags.line.edge, tags.shade);
        canvas.drawRect(tags.line.box, tags.bar);
        canvas.restore();
      }
    } else {
      const rays = deckTagRays(lean, still);
      const size = rays.scale + DECK_TAG_POP.rays * pop;
      canvas.save();
      canvas.scale(size, size);
      for (const ray of word.rays) {
        ray.paint.setAlphaf(rays.alpha * opacity);
        canvas.drawPath(ray.path, ray.paint);
      }
      canvas.restore();
    }
    drawWord(canvas, tags, word, lean, pop, opacity, still, width);
    canvas.restore();
  }
}
