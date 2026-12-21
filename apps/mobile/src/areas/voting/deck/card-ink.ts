import { BRAND_BUTTONS, BRAND_SHAPE, BRAND_SINK, brandSinkLook, DECK_MARK, QUICK_CARD_BUTTON_SPAN, QUICK_CARD_MARK_SPAN, type DeckMarkPose } from '@clube-do-jogo/domain';
import { BlendMode, ClipOp, FilterMode, MipmapMode, PaintStyle, Skia, TileMode, type SkCanvas, type SkColor, type SkImage, type SkPaint, type SkRect, type SkRRect, type SkShader } from '@shopify/react-native-skia';
import { cardFoilPlan, foilMotion, motionAmount, motionStrength, type FoilBlend, type FoilPlan, type FoilShape } from './foil';
import { CARD_ROOM, cardEdge, cardRadius } from './geometry';
import { DECK_STYLE } from './style';

const DOTS = Skia.RuntimeEffect.Make(`
uniform float2 origin;
uniform float2 tile;
uniform float2 at;
uniform float radius;
uniform float4 color;
half4 main(float2 p) {
  float2 q = mod(p - origin, tile) - at;
  float t = clamp((length(q) - radius) / (1.2 * radius), 0.0, 1.0);
  float a = color.a * (1.0 - t);
  return half4(color.rgb * (1.0 - t) * a, a);
}`);

const BLEND_MODES: Record<FoilBlend, BlendMode> = {
  srcOver: BlendMode.SrcOver,
  colorDodge: BlendMode.ColorDodge,
  hardLight: BlendMode.HardLight,
  softLight: BlendMode.SoftLight,
  screen: BlendMode.Screen,
  overlay: BlendMode.Overlay,
  multiply: BlendMode.Multiply,
};

export interface InkLayer {
  paint: SkPaint;
  mx: number;
  my: number;
  o0: number;
  o1: number;
  damping: number;
}

export interface InkLine {
  rrect: SkRRect;
  paint: SkPaint;
  alpha: number;
}

export interface CardInk {
  width: number;
  height: number;
  edge: InkLayer;
  art: InkLayer[];
  frame: InkLayer[];
  glare: InkLayer[];
  outer: SkRRect;
  face: SkRRect;
  window: SkRRect | null;
  lines: InkLine[];
  sheen: SkPaint;
  field: SkRect;
  full: SkRect;
  room: SkRect;
}

export interface CardSprite {
  base: SkImage;
  over: SkImage;
  baseSource: SkRect;
  overSource: SkRect;
  ink: CardInk;
  bleedBand: boolean;
  image: SkPaint;
  dim: SkPaint;
}

export interface BackSprite {
  image: SkImage;
  source: SkRect;
  room: SkRect;
  paint: SkPaint;
  mark: MarkSprite | null;
}

export interface MarkArt {
  bubble: SkImage;
  buttons: SkImage;
}

export interface MarkSprite extends MarkArt {
  bubbleSource: SkRect;
  bubbleRoom: SkRect;
  buttonSources: SkRect[];
  buttonRoom: SkRect;
  paint: SkPaint;
  shade: SkPaint;
}

function shapeShader(shape: FoilShape): SkShader {
  switch (shape.kind) {
    case 'linear':
      return Skia.Shader.MakeLinearGradient(
        { x: shape.from[0], y: shape.from[1] },
        { x: shape.to[0], y: shape.to[1] },
        shape.colors.map((color) => Skia.Color(color)),
        shape.positions,
        shape.repeat ? TileMode.Repeat : TileMode.Clamp,
      );
    case 'radial': {
      const matrix = Skia.Matrix().translate(shape.center[0], shape.center[1]).scale(1, shape.scaleY).translate(-shape.center[0], -shape.center[1]);
      return Skia.Shader.MakeRadialGradient({ x: shape.center[0], y: shape.center[1] }, shape.radius, shape.colors.map((color) => Skia.Color(color)), shape.positions, TileMode.Clamp, matrix);
    }
    case 'dots': {
      const color = Skia.Color(shape.color);
      if (!DOTS) return Skia.Shader.MakeColor(Skia.Color('transparent'));
      return DOTS.makeShader([shape.origin[0], shape.origin[1], shape.tile[0], shape.tile[1], shape.at[0], shape.at[1], shape.radius, color[0], color[1], color[2], color[3]]);
    }
  }
}

export function inkLayer(plan: FoilPlan): InkLayer {
  const shaders = plan.shapes.map(shapeShader);
  const mode = BLEND_MODES[plan.mix];
  const shader = shaders.reduceRight((inner, outer) => Skia.Shader.MakeBlend(mode, outer, inner));
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(shader);
  paint.setBlendMode(BLEND_MODES[plan.blend]);
  return { paint, mx: plan.mx, my: plan.my, o0: plan.o0, o1: plan.o1, damping: plan.damping };
}

const SHEEN_COLORS = ['rgba(90,230,255,0)', 'rgba(90,230,255,0.55)', 'rgba(255,255,255,0.85)', 'rgba(255,90,220,0.55)', 'rgba(255,205,90,0.5)', 'rgba(130,255,150,0.35)', 'rgba(90,230,255,0)'];
const SHEEN_STOPS = [0, 0.18, 0.3, 0.42, 0.56, 0.7, 1];

function sheenPaint(width: number, height: number): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(
    Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: width * 1.1, y: height * 0.45 }, SHEEN_COLORS.map((color) => Skia.Color(color)), SHEEN_STOPS, TileMode.Repeat),
  );
  paint.setBlendMode(BlendMode.Screen);
  return paint;
}

function inkLine(rrect: SkRRect, color: string, alpha: number): InkLine {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(1);
  paint.setColor(Skia.Color(color));
  return { rrect, paint, alpha };
}

export function cardInk(gameId: string, width: number): CardInk {
  const plan = cardFoilPlan(gameId, width);
  const { height } = plan;
  const radius = cardRadius(width);
  const edge = cardEdge(width);
  const face = Skia.RRectXY(Skia.XYWHRect(edge, edge, width - edge * 2, height - edge * 2), radius - edge, radius - edge);
  let window: SkRRect | null = null;
  const lines: InkLine[] = [];
  if (plan.band !== null) {
    const b = plan.band;
    const x = edge + b;
    const w = width - edge * 2 - b * 2;
    const h = height - edge * 2 - b * 2;
    const r = (width / 100) * 2.6;
    lines.push(inkLine(Skia.RRectXY(Skia.XYWHRect(x - 0.5, x - 0.5, w + 1, h + 1), r + 0.5, r + 0.5), '#000000', 0.28));
    lines.push(inkLine(Skia.RRectXY(Skia.XYWHRect(x + 0.5, x + 0.5, w - 1, h - 1), r - 0.5, r - 0.5), '#ffffff', 0.5));
    window = Skia.RRectXY(Skia.XYWHRect(edge + b, edge + b, width - b * 2, height - b * 2), 0, 0);
  }
  return {
    width,
    height,
    edge: inkLayer(plan.edge),
    art: plan.art.map(inkLayer),
    frame: plan.frame.map(inkLayer),
    glare: plan.glare.map(inkLayer),
    outer: Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius),
    face,
    window,
    lines,
    sheen: sheenPaint(width, height),
    field: Skia.XYWHRect(-width * 4, -height * 2, width * 9, height * 5),
    full: Skia.XYWHRect(0, 0, width, height),
    room: Skia.XYWHRect(-CARD_ROOM, -CARD_ROOM, width + CARD_ROOM * 2, height + CARD_ROOM * 2),
  };
}

export function makeSprite(base: SkImage, over: SkImage, ink: CardInk, bleedBand: boolean): CardSprite {
  const image = Skia.Paint();
  image.setAntiAlias(true);
  const dim = Skia.Paint();
  dim.setAntiAlias(true);
  return { base, over, baseSource: Skia.XYWHRect(0, 0, base.width(), base.height()), overSource: Skia.XYWHRect(0, 0, over.width(), over.height()), ink, bleedBand, image, dim };
}

export function makeMarkSprite(art: MarkArt): MarkSprite {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const shade = Skia.Paint();
  shade.setAntiAlias(true);
  shade.setColor(Skia.Color('#000000'));
  const cell = art.buttons.height();
  const span = QUICK_CARD_MARK_SPAN;
  const button = QUICK_CARD_BUTTON_SPAN;
  return {
    ...art,
    bubbleSource: Skia.XYWHRect(0, 0, art.bubble.width(), art.bubble.height()),
    bubbleRoom: Skia.XYWHRect(-span / 2, -span / 2, span, span),
    buttonSources: BRAND_BUTTONS.map((_, slot) => Skia.XYWHRect(slot * cell, 0, cell, cell)),
    buttonRoom: Skia.XYWHRect(-button / 2, -button / 2, button, button),
    paint,
    shade,
  };
}

export function makeBackSprite(image: SkImage, width: number, height: number, mark: MarkSprite | null): BackSprite {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  return { image, source: Skia.XYWHRect(0, 0, image.width(), image.height()), room: Skia.XYWHRect(-CARD_ROOM, -CARD_ROOM, width + CARD_ROOM * 2, height + CARD_ROOM * 2), paint, mark };
}

export function disposeSprite(sprite: CardSprite) {
  sprite.base.dispose();
  sprite.over.dispose();
}

function shifted(shape: SkRRect, dx: number, dy: number): SkRRect {
  'worklet';
  return { rect: { x: shape.rect.x - dx, y: shape.rect.y - dy, width: shape.rect.width, height: shape.rect.height }, rx: shape.rx, ry: shape.ry };
}

function drawLayer(canvas: SkCanvas, layer: InkLayer, ink: CardInk, look: CardLook, outer: SkRRect, inner: SkRRect | null, strength: number) {
  'worklet';
  const motion = foilMotion(layer, ink.width, ink.height, look.nx, look.ny);
  const opacity = motion.opacity * look.alpha * strength;
  if (opacity <= 0.002) return;
  layer.paint.setAlphaf(Math.min(1, opacity));
  canvas.save();
  canvas.translate(motion.dx, motion.dy);
  if (inner) canvas.drawDRRect(shifted(outer, motion.dx, motion.dy), shifted(inner, motion.dx, motion.dy), layer.paint);
  else canvas.drawRRect(shifted(outer, motion.dx, motion.dy), layer.paint);
  canvas.restore();
}

function drawImage(canvas: SkCanvas, image: SkImage, source: SkRect, dest: SkRect, paint: SkPaint) {
  'worklet';
  canvas.drawImageRectOptions(image, source, dest, FilterMode.Linear, MipmapMode.None, paint);
}

export interface CardLook {
  alpha: number;
  nx: number;
  ny: number;
  foil: boolean;
  dim: number;
  shade: SkColor;
  turnX: number;
  turnY: number;
}

function drawSheen(canvas: SkCanvas, ink: CardInk, look: CardLook, amount: number) {
  'worklet';
  const travel = (look.turnX + look.turnY * 0.7) * ink.width * DECK_STYLE.foil.sweep;
  ink.sheen.setAlphaf(Math.min(1, DECK_STYLE.foil.sheen * amount * look.alpha));
  canvas.save();
  canvas.clipRRect(ink.face, ClipOp.Intersect, true);
  canvas.translate(travel, travel * 0.4);
  canvas.drawRect(ink.field, ink.sheen);
  canvas.restore();
}

export function drawCard(canvas: SkCanvas, sprite: CardSprite, look: CardLook) {
  'worklet';
  const { ink } = sprite;
  if (look.alpha <= 0) return;
  sprite.image.setAlphaf(Math.min(1, look.alpha));
  drawImage(canvas, sprite.base, sprite.baseSource, ink.room, sprite.image);
  const { foil } = DECK_STYLE;
  const amount = motionAmount(look.turnX, look.turnY, foil.response);
  const strength = motionStrength(foil.strength, foil.moving, amount);
  drawLayer(canvas, ink.edge, ink, look, ink.outer, ink.face, motionStrength(DECK_STYLE.frame.holo, foil.edgeMoving, amount));
  if (look.foil) {
    for (const layer of ink.art) drawLayer(canvas, layer, ink, look, ink.face, null, strength);
    const band = sprite.bleedBand ? ink.window : null;
    for (const layer of ink.frame) drawLayer(canvas, layer, ink, look, ink.face, band, strength);
    if (band) {
      for (const line of ink.lines) {
        line.paint.setAlphaf(line.alpha * look.alpha);
        canvas.drawRRect(line.rrect, line.paint);
      }
    }
  }
  if (look.foil && amount > 0.01) drawSheen(canvas, ink, look, amount);
  drawImage(canvas, sprite.over, sprite.overSource, ink.full, sprite.image);
  if (look.foil) for (const layer of ink.glare) drawLayer(canvas, layer, ink, look, ink.face, null, motionStrength(1, foil.glareMoving, amount));
  if (look.dim > 0) {
    sprite.dim.setColor(look.shade);
    sprite.dim.setAlphaf(Math.min(1, look.dim * look.alpha));
    canvas.drawRRect(ink.outer, sprite.dim);
  }
}

export function drawBackCard(canvas: SkCanvas, back: BackSprite, alpha: number, dim: number, shade: SkColor, ink: { outer: SkRRect; dim: SkPaint } | null) {
  'worklet';
  if (alpha <= 0) return;
  back.paint.setAlphaf(Math.min(1, alpha));
  drawImage(canvas, back.image, back.source, back.room, back.paint);
  if (dim > 0 && ink) {
    ink.dim.setColor(shade);
    ink.dim.setAlphaf(Math.min(1, dim * alpha));
    canvas.drawRRect(ink.outer, ink.dim);
  }
}

export function drawMark(canvas: SkCanvas, mark: MarkSprite, pose: DeckMarkPose, x: number, y: number, width: number) {
  'worklet';
  const unit = DECK_MARK.unit * width * pose.scale;
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(unit, unit);
  if (pose.bubble > 0) {
    canvas.save();
    canvas.scale(pose.bubbleScale, pose.bubbleScale);
    mark.paint.setAlphaf(pose.bubble);
    drawImage(canvas, mark.bubble, mark.bubbleSource, mark.bubbleRoom, mark.paint);
    canvas.restore();
  }
  mark.paint.setAlphaf(1);
  const sink = brandSinkLook(pose.sink);
  for (let slot = 0; slot < mark.buttonSources.length; slot++) {
    const size = pose.buttons[slot];
    if (size <= 0) continue;
    canvas.save();
    canvas.translate(BRAND_BUTTONS[slot].x * BRAND_SHAPE.offset, BRAND_BUTTONS[slot].y * BRAND_SHAPE.offset);
    if (sink.hole > 0) {
      mark.shade.setAlphaf(sink.hole);
      canvas.drawCircle(0, 0, BRAND_SINK.hole, mark.shade);
    }
    canvas.translate(0, sink.y);
    canvas.scale(size * sink.scale, size * sink.scale);
    drawImage(canvas, mark.buttons, mark.buttonSources[slot], mark.buttonRoom, mark.paint);
    if (sink.shade > 0) {
      mark.shade.setAlphaf(sink.shade);
      canvas.drawCircle(0, 0, BRAND_SHAPE.radius, mark.shade);
    }
    canvas.restore();
  }
  canvas.restore();
}
