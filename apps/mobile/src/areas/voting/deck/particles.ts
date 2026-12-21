import { BlendMode, PaintStyle, Skia, TileMode, type SkCanvas, type SkColor, type SkImage, type SkPaint, type SkPath, type SkRect, type SkRSXform } from '@shopify/react-native-skia';
import {
  BRAND_BUTTONS,
  BRAND_SHAPE,
  BRAND_SLOT_COLORS,
  DECK_FINALE,
  DECK_MARK,
  DECK_SPRITES,
  deckContactRing,
  deckDark,
  deckDustSprite,
  deckEmberSprite,
  deckFlash,
  deckGlow,
  deckImpactRings,
  deckLandRing,
  deckOrbitSprite,
  deckPalette,
  deckRayPose,
  deckRays,
  deckShock,
  deckStreamColor,
  deckStreamCount,
  PARTICLE_CELL as CELL,
  placeDust,
  placeEmbers,
  placeOrbit,
  placeStreaks,
  placeStreams,
  type DeckShow,
  type DeckSprite,
} from '@clube-do-jogo/domain';

const CELLS: readonly DeckSprite[] = ['wisp', 'streak', 'puff', 'shard'];

export interface Swarm {
  sources: SkRect[];
  xforms: SkRSXform[];
  colors: SkColor[];
}

interface Power {
  orbit: Swarm;
  sparks: Swarm;
  debris: Swarm;
  echo: Swarm;
  embers: Swarm;
  rays: { path: SkPath; paint: SkPaint }[];
  dark: SkPaint;
}

export interface Burst {
  atlas: SkImage;
  streams: Swarm;
  streaks: Swarm;
  dust: Swarm;
  power: Power | null;
  finale: { wisps: Swarm; streaks: Swarm; dust: Swarm };
  paint: SkPaint;
  glow: SkPaint;
  ring: SkPaint;
  brightRing: SkPaint;
  slotGlow: SkPaint[];
  slotRing: SkPaint[];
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
  const white = solid(DECK_SPRITES.light);
  const shade = solid(DECK_SPRITES.shade);
  const shape = (svg: string, cell: number, paint: SkPaint) => {
    const path = Skia.Path.MakeFromSVGString(svg);
    if (!path) return;
    canvas.save();
    canvas.translate(cell * CELL, 0);
    canvas.drawPath(path, paint);
    canvas.restore();
  };
  shape(DECK_SPRITES.wisp, 0, white);
  shape(DECK_SPRITES.streak, 1, white);
  for (const [x, y, r] of DECK_SPRITES.puff) canvas.drawCircle(CELL * 2 + x, y, r, shade);
  for (const [x, y, r] of DECK_SPRITES.puffLight) canvas.drawCircle(CELL * 2 + x, y, r, white);
  shape(DECK_SPRITES.shard, 3, shade);
  shape(DECK_SPRITES.facet, 3, white);
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

function swarm(size: number, sprite: (i: number) => DeckSprite, color: (i: number) => string): Swarm {
  return {
    sources: Array.from({ length: size }, (_, i) => Skia.XYWHRect(CELLS.indexOf(sprite(i)) * CELL, 0, CELL, CELL)),
    xforms: Array.from({ length: size }, () => Skia.RSXform(0, 0, 0, 0)),
    colors: Array.from({ length: size }, (_, i) => Skia.Color(color(i))),
  };
}

function glowPaint(color: string): SkPaint {
  const clear = Skia.Color(color);
  clear[3] = 0;
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 1, [Skia.Color(color), clear], [0, 1], TileMode.Clamp));
  return paint;
}

function strokePaint(color: string): SkPaint {
  const paint = solid(color);
  paint.setStyle(PaintStyle.Stroke);
  return paint;
}

function rayPaths(show: DeckShow, colors: readonly string[]): Power['rays'] {
  const wedges = deckRays(show);
  return colors.map((color, slot) => {
    const builder = Skia.PathBuilder.Make();
    wedges.forEach(({ from, to }, i) => {
      if (i % colors.length !== slot) return;
      builder.moveTo(0, 0).lineTo(Math.cos(from), Math.sin(from)).lineTo(Math.cos(to), Math.sin(to)).close();
    });
    return { path: builder.build(), paint: solid(color) };
  });
}

export function makeBurst(accent: string, show: DeckShow): Burst | null {
  const atlas = atlasImage();
  if (!atlas) return null;
  const { club, bright, dusty, flash } = deckPalette(accent);
  const wisps = (size: number) => swarm(size, () => 'wisp', (i) => club[i % club.length]);
  const streaks = (size: number) => swarm(size, () => 'streak', (i) => bright[i % bright.length]);
  const dust = (size: number) => swarm(size, deckDustSprite, (i) => dusty[i % dusty.length]);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  return {
    atlas,
    streams: swarm(deckStreamCount(show), () => 'wisp', (i) => deckStreamColor(i, show)),
    streaks: streaks(show.impact.streaks),
    dust: dust(show.impact.dust),
    power: show.power && {
      orbit: swarm(show.power.orbit, deckOrbitSprite, (i) => (i % 3 ? club : bright)[i % club.length]),
      sparks: streaks(show.power.sparks),
      debris: dust(show.power.debris),
      echo: streaks(show.power.echo),
      embers: swarm(show.power.embers, deckEmberSprite, (i) => club[i % club.length]),
      rays: rayPaths(show, bright),
      dark: solid('#040309'),
    },
    finale: { wisps: wisps(DECK_FINALE.wisps), streaks: streaks(DECK_FINALE.streaks), dust: dust(DECK_FINALE.dust) },
    paint,
    glow: glowPaint(accent),
    ring: strokePaint(accent),
    brightRing: strokePaint(bright[0]),
    slotGlow: BRAND_SLOT_COLORS.map(glowPaint),
    slotRing: BRAND_SLOT_COLORS.map(strokePaint),
    flash: solid(flash),
    field: Skia.XYWHRect(-2000, -2000, 6000, 6000),
  };
}

export function drawSwarm(canvas: SkCanvas, burst: Burst, swarm: Swarm) {
  'worklet';
  canvas.drawAtlas(burst.atlas, swarm.sources, swarm.xforms, burst.paint, BlendMode.Modulate, swarm.colors);
}

function glowAt(canvas: SkCanvas, paint: SkPaint, x: number, y: number, radius: number, stretch: number, alpha: number) {
  'worklet';
  if (alpha <= 0.002) return;
  paint.setAlphaf(Math.min(1, alpha));
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(radius, radius * stretch);
  canvas.drawCircle(0, 0, 1, paint);
  canvas.restore();
}

function ringAt(canvas: SkCanvas, paint: SkPaint, x: number, y: number, radius: number, stroke: number, alpha: number) {
  'worklet';
  if (alpha <= 0.002) return;
  paint.setAlphaf(Math.min(1, alpha));
  paint.setStrokeWidth(stroke);
  canvas.drawCircle(x, y, radius, paint);
}

export function drawGlow(canvas: SkCanvas, burst: Burst, x: number, y: number, radius: number, alpha: number) {
  'worklet';
  glowAt(canvas, burst.glow, x, y, radius, 1.15, alpha);
}

export function drawRing(canvas: SkCanvas, burst: Burst, x: number, y: number, radius: number, stroke: number, alpha: number) {
  'worklet';
  ringAt(canvas, burst.ring, x, y, radius, stroke, alpha);
}

export function drawShock(canvas: SkCanvas, burst: Burst, x: number, y: number, unit: number, p: number, alpha: number) {
  'worklet';
  if (p >= 1) return;
  for (const ring of deckShock(p, alpha)) drawRing(canvas, burst, x, y, unit * ring.radius, ring.stroke, ring.alpha);
}

export function drawFlash(canvas: SkCanvas, burst: Burst, alpha: number) {
  'worklet';
  if (alpha <= 0.002) return;
  burst.flash.setAlphaf(alpha);
  canvas.drawRect(burst.field, burst.flash);
}

function drawRays(canvas: SkCanvas, rays: Power['rays'], t: number, x: number, y: number, reach: number, show: DeckShow) {
  'worklet';
  const pose = deckRayPose(t, show);
  if (!pose) return;
  canvas.save();
  canvas.translate(x, y);
  canvas.rotate((pose.turn * 180) / Math.PI, 0, 0);
  canvas.scale(reach, reach);
  for (const { path, paint } of rays) {
    paint.setAlphaf(pose.alpha);
    canvas.drawPath(path, paint);
  }
  canvas.restore();
}

export function drawUnder(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number, show: DeckShow) {
  'worklet';
  const { enter, build, impact, power } = show;
  const x = width / 2;
  const y = height / 2;
  if (burst.power) {
    const dark = deckDark(t, show);
    if (dark > 0) {
      burst.power.dark.setAlphaf(dark);
      canvas.drawRect(burst.field, burst.power.dark);
    }
    drawRays(canvas, burst.power.rays, t, x, y, width * 3, show);
  }
  const glow = deckGlow(t, show);
  drawGlow(canvas, burst, x, y, width * glow.radius, glow.alpha);
  if (power && burst.power && t >= build.contactAt && t < build.contactAt + power.debrisMs) {
    placeDust(burst.power.debris.xforms, t, build.contactAt, power.debrisMs, x, y, width * power.debrisSpread, width * power.debrisFall, width * power.debrisSize);
    drawSwarm(canvas, burst, burst.power.debris);
  }
  if (t < enter.burstAt || t >= enter.burstAt + impact.ms) return;
  placeDust(burst.dust.xforms, t, enter.burstAt, impact.ms, x, y, width * impact.spread, height * impact.fall, width * impact.dustSize);
  drawSwarm(canvas, burst, burst.dust);
}

function drawBuild(canvas: SkCanvas, burst: Burst, t: number, x: number, y: number, width: number, show: DeckShow) {
  'worklet';
  const { build, power } = show;
  if (t < build.streamsEnd) {
    placeStreams(burst.streams.xforms, t, x, y, width, show);
    drawSwarm(canvas, burst, burst.streams);
  }
  if (power && burst.power) {
    if (t < build.contactAt) {
      placeOrbit(burst.power.orbit.xforms, t, x, y, width, show);
      drawSwarm(canvas, burst, burst.power.orbit);
    } else if (t < build.contactAt + power.sparkMs) {
      placeStreaks(burst.power.sparks.xforms, t, build.contactAt, power.sparkMs, x, y, width * power.sparkReach, width * power.sparkSize);
      drawSwarm(canvas, burst, burst.power.sparks);
    }
  }
  const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
  for (let slot = 0; slot < BRAND_BUTTONS.length; slot++) {
    const ring = deckLandRing(t, slot, show);
    if (!ring) continue;
    const bx = x + BRAND_BUTTONS[slot].x * home;
    const by = y + BRAND_BUTTONS[slot].y * home;
    glowAt(canvas, burst.slotGlow[slot], bx, by, width * build.landGlow, 1, ring.glow);
    ringAt(canvas, burst.slotRing[slot], bx, by, width * ring.radius, ring.stroke, ring.alpha);
  }
  const contact = deckContactRing(t, show);
  if (!contact) return;
  const radius = width * contact.radius;
  const oval = { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 };
  for (let slot = 0; slot < burst.slotRing.length; slot++) {
    const paint = burst.slotRing[slot];
    paint.setAlphaf(contact.alpha);
    paint.setStrokeWidth(contact.stroke);
    canvas.drawArc(oval, slot * 90 - 135, 90, false, paint);
  }
}

export function drawOver(canvas: SkCanvas, burst: Burst, t: number, width: number, height: number, show: DeckShow) {
  'worklet';
  const { enter, impact, power } = show;
  const x = width / 2;
  const y = height / 2;
  drawFlash(canvas, burst, deckFlash(t, show));
  if (t < enter.burstAt) {
    drawBuild(canvas, burst, t, x, y, width, show);
    return;
  }
  for (const ring of deckImpactRings(t, show)) ringAt(canvas, ring.bright ? burst.brightRing : burst.ring, x, y, width * ring.radius, ring.stroke, ring.alpha);
  if (t < enter.burstAt + impact.streakMs) {
    placeStreaks(burst.streaks.xforms, t, enter.burstAt, impact.streakMs, x, y, width * impact.reach, width * impact.streakSize);
    drawSwarm(canvas, burst, burst.streaks);
  }
  if (!power || !burst.power) return;
  placeEmbers(burst.power.embers.xforms, t, x, y, width, show);
  drawSwarm(canvas, burst, burst.power.embers);
  const echoAt = enter.burstAt + power.echoAfter;
  if (t < echoAt || t >= echoAt + power.echoMs) return;
  placeStreaks(burst.power.echo.xforms, t, echoAt, power.echoMs, x, y, width * power.echoReach, width * power.echoSize);
  drawSwarm(canvas, burst, burst.power.echo);
}
