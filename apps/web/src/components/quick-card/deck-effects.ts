import {
  BRAND_BUTTONS,
  BRAND_SHAPE,
  DECK_FINALE as F,
  DECK_MARK,
  DECK_SPRITES,
  deckClockFix,
  deckContactRing,
  deckDustSprite,
  deckEmberSprite,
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
  EFFECT_BUDGET,
  mixHex,
  phase,
  placeDust,
  placeEmbers,
  placeOrbit,
  placeStreaks,
  placeStreams,
  placeWisps,
  type DeckShow,
  type DeckSprite,
  type Placed,
} from "@clube-do-jogo/domain";

const SHADE = 1 - parseInt(DECK_SPRITES.shade.slice(1, 3), 16) / 255;
const FALLBACK_ACCENT = "#9b87ff";
const QUARTER = Math.PI / 2;

class Spot implements Placed {
  scos = 0;
  ssin = 0;
  tx = 0;
  ty = 0;
  set(scos: number, ssin: number, tx: number, ty: number) {
    this.scos = scos;
    this.ssin = ssin;
    this.tx = tx;
    this.ty = ty;
  }
}

interface Swarm {
  spots: Spot[];
  sprites: DeckSprite[];
  colors: string[];
}

function swarm(size: number, sprite: (i: number) => DeckSprite, color: (i: number) => string): Swarm {
  const each = <T,>(value: (i: number) => T) => Array.from({ length: size }, (_, i) => value(i));
  return { spots: each(() => new Spot()), sprites: each(sprite), colors: each(color) };
}

function spritePaths() {
  const circles = (list: readonly (readonly [number, number, number])[]) => {
    const path = new Path2D();
    for (const [x, y, r] of list) {
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, Math.PI * 2);
    }
    return path;
  };
  return {
    wisp: { light: new Path2D(DECK_SPRITES.wisp), shade: null },
    streak: { light: new Path2D(DECK_SPRITES.streak), shade: null },
    puff: { light: circles(DECK_SPRITES.puffLight), shade: circles(DECK_SPRITES.puff) },
    shard: { light: new Path2D(DECK_SPRITES.facet), shade: new Path2D(DECK_SPRITES.shard) },
  } satisfies Record<DeckSprite, { light: Path2D; shade: Path2D | null }>;
}

export function accentHex(element: Element): string {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return FALLBACK_ACCENT;
  context.fillStyle = FALLBACK_ACCENT;
  context.fillStyle = getComputedStyle(element).getPropertyValue("--accent").trim() || FALLBACK_ACCENT;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export interface DeckLayer {
  clear: () => void;
  glow: (color: string, x: number, y: number, radius: number, alpha: number, stretch?: number) => void;
  ring: (color: string, x: number, y: number, radius: number, stroke: number, alpha: number, from?: number, to?: number) => void;
  swarm: (group: Swarm) => void;
  rays: (wedges: readonly { from: number; to: number }[], colors: readonly string[], turn: number, reach: number, alpha: number) => void;
}

export function deckLayer(canvas: HTMLCanvasElement | null): DeckLayer | null {
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return null;
  const dpr = Math.min(EFFECT_BUDGET.dprCap, window.devicePixelRatio || 1);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const paths = spritePaths();
  const left = (width / 2) * dpr;
  const top = (height / 2) * dpr;
  const centre = () => context.setTransform(dpr, 0, 0, dpr, left, top);
  let drawn = false;
  return {
    clear: () => {
      if (!drawn) return;
      drawn = false;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    },
    glow: (color, x, y, radius, alpha, stretch = 1) => {
      if (alpha <= 0.002) return;
      drawn = true;
      centre();
      context.translate(x, y);
      context.scale(radius, radius * stretch);
      const fill = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      fill.addColorStop(0, color);
      fill.addColorStop(1, `${color}00`);
      context.globalAlpha = Math.min(1, alpha);
      context.fillStyle = fill;
      context.fillRect(-1, -1, 2, 2);
      context.globalAlpha = 1;
    },
    ring: (color, x, y, radius, stroke, alpha, from = 0, to = Math.PI * 2) => {
      if (alpha <= 0.002) return;
      drawn = true;
      centre();
      context.globalAlpha = Math.min(1, alpha);
      context.strokeStyle = color;
      context.lineWidth = stroke;
      context.beginPath();
      context.arc(x, y, radius, from, to);
      context.stroke();
      context.globalAlpha = 1;
    },
    rays: (wedges, colors, turn, reach, alpha) => {
      drawn = true;
      centre();
      context.globalAlpha = alpha;
      wedges.forEach(({ from, to }, i) => {
        context.fillStyle = colors[i % colors.length];
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(Math.cos(from + turn) * reach, Math.sin(from + turn) * reach);
        context.lineTo(Math.cos(to + turn) * reach, Math.sin(to + turn) * reach);
        context.fill();
      });
      context.globalAlpha = 1;
    },
    swarm: ({ spots, sprites, colors }) => {
      drawn = true;
      spots.forEach(({ scos, ssin, tx, ty }, i) => {
        if (!scos && !ssin) return;
        context.setTransform(dpr * scos, dpr * ssin, -dpr * ssin, dpr * scos, left + dpr * tx, top + dpr * ty);
        const { light, shade } = paths[sprites[i]];
        if (shade) {
          context.fillStyle = mixHex(colors[i], "#000000", SHADE);
          context.fill(shade);
        }
        context.fillStyle = colors[i];
        context.fill(light);
      });
    },
  };
}

function shock(layer: DeckLayer, color: string, unit: number, p: number, alpha: number) {
  if (p >= 1) return;
  for (const ring of deckShock(p, alpha)) layer.ring(color, 0, 0, unit * ring.radius, ring.stroke, ring.alpha);
}

function swarmsFor(accent: string) {
  const { club, bright, dusty } = deckPalette(accent);
  return {
    club,
    bright,
    wisps: (size: number) => swarm(size, () => "wisp", (i) => club[i % club.length]),
    streaks: (size: number) => swarm(size, () => "streak", (i) => bright[i % bright.length]),
    dust: (size: number) => swarm(size, deckDustSprite, (i) => dusty[i % dusty.length]),
  };
}

export function openingEffects(accent: string, width: number, height: number, show: DeckShow) {
  const { enter, build, impact, power } = show;
  const make = swarmsFor(accent);
  const { club, bright } = make;
  const streams = swarm(deckStreamCount(show), () => "wisp", (i) => deckStreamColor(i, show));
  const streaks = make.streaks(impact.streaks);
  const dust = make.dust(impact.dust);
  const extra = power && {
    ...power,
    orbiting: swarm(power.orbit, deckOrbitSprite, (i) => (i % 3 ? club : bright)[i % club.length]),
    sparking: make.streaks(power.sparks),
    broken: make.dust(power.debris),
    echoing: make.streaks(power.echo),
    glowing: swarm(power.embers, deckEmberSprite, (i) => club[i % club.length]),
    wedges: deckRays(show),
  };
  const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
  const during = (t: number, from: number, ms: number) => t >= from && t < from + ms;
  const { burstAt } = enter;
  const { contactAt } = build;
  return {
    under: (layer: DeckLayer, t: number) => {
      layer.clear();
      const rays = deckRayPose(t, show);
      if (extra && rays) layer.rays(extra.wedges, bright, rays.turn, width * 3, rays.alpha);
      const glow = deckGlow(t, show);
      layer.glow(accent, 0, 0, width * glow.radius, glow.alpha, 1.15);
      if (extra && during(t, contactAt, extra.debrisMs)) {
        placeDust(extra.broken.spots, t, contactAt, extra.debrisMs, 0, 0, width * extra.debrisSpread, width * extra.debrisFall, width * extra.debrisSize);
        layer.swarm(extra.broken);
      }
      if (!during(t, burstAt, impact.ms)) return;
      placeDust(dust.spots, t, burstAt, impact.ms, 0, 0, width * impact.spread, height * impact.fall, width * impact.dustSize);
      layer.swarm(dust);
    },
    over: (layer: DeckLayer, t: number) => {
      layer.clear();
      if (t < build.streamsEnd) {
        placeStreams(streams.spots, t, 0, 0, width, show);
        layer.swarm(streams);
      }
      if (extra && t < contactAt) {
        placeOrbit(extra.orbiting.spots, t, 0, 0, width, show);
        layer.swarm(extra.orbiting);
      }
      if (extra && during(t, contactAt, extra.sparkMs)) {
        placeStreaks(extra.sparking.spots, t, contactAt, extra.sparkMs, 0, 0, width * extra.sparkReach, width * extra.sparkSize);
        layer.swarm(extra.sparking);
      }
      BRAND_BUTTONS.forEach(({ x, y, color }, slot) => {
        const ring = deckLandRing(t, slot, show);
        if (!ring) return;
        layer.glow(color, x * home, y * home, width * build.landGlow, ring.glow);
        layer.ring(color, x * home, y * home, width * ring.radius, ring.stroke, ring.alpha);
      });
      const contact = deckContactRing(t, show);
      if (contact) BRAND_BUTTONS.forEach(({ color }, slot) => layer.ring(color, 0, 0, width * contact.radius, contact.stroke, contact.alpha, (slot - 1.5) * QUARTER, (slot - 0.5) * QUARTER));
      for (const ring of deckImpactRings(t, show)) layer.ring(ring.bright ? bright[0] : accent, 0, 0, width * ring.radius, ring.stroke, ring.alpha);
      if (during(t, burstAt, impact.streakMs)) {
        placeStreaks(streaks.spots, t, burstAt, impact.streakMs, 0, 0, width * impact.reach, width * impact.streakSize);
        layer.swarm(streaks);
      }
      if (!extra || t < burstAt) return;
      placeEmbers(extra.glowing.spots, t, 0, 0, width, show);
      layer.swarm(extra.glowing);
      if (!during(t, burstAt + extra.echoAfter, extra.echoMs)) return;
      placeStreaks(extra.echoing.spots, t, burstAt + extra.echoAfter, extra.echoMs, 0, 0, width * extra.echoReach, width * extra.echoSize);
      layer.swarm(extra.echoing);
    },
  };
}

export function finaleEffects(accent: string, unit: number, fall: number) {
  const make = swarmsFor(accent);
  const wisps = make.wisps(F.wisps);
  const streaks = make.streaks(F.streaks);
  const dust = make.dust(F.dust);
  return (layer: DeckLayer, t: number) => {
    layer.clear();
    if (t < F.impactAt) {
      const built = phase(t, 0, F.impactAt);
      layer.glow(accent, 0, 0, unit * (0.3 + 0.5 * built), built * built * F.glow, 1.15);
      layer.ring(accent, 0, 0, unit * (1.4 - 1.25 * built * built), 1.5 + 6 * built, built * F.ring);
      placeWisps(wisps.spots, t, 0, F.impactAt, 0, 0, unit * 1.3, F.wispSize);
      layer.swarm(wisps);
      return;
    }
    if (t < F.impactAt + F.dustLife) {
      placeDust(dust.spots, t, F.impactAt, F.dustLife, 0, 0, unit, fall, F.dustSize);
      layer.swarm(dust);
    }
    shock(layer, accent, unit, phase(t, F.impactAt, F.ringLife), F.ring);
    if (t < F.impactAt + F.streakLife) {
      placeStreaks(streaks.spots, t, F.impactAt, F.streakLife, 0, 0, unit, F.streakSize);
      layer.swarm(streaks);
    }
    const settled = phase(t, F.settleAt, F.settleLife);
    if (settled > 0) layer.ring(accent, 0, 0, unit * (0.18 + 0.5 * settled), 2, (1 - settled) * F.settle);
  };
}

const STEP_MAX_MS = 100;
const LAG_MAX_MS = 400;

export function runDeckClock(total: number, frame: (t: number) => void, done: () => void, heard: () => number | null = () => null): () => void {
  let handle = 0;
  let start: number | null = null;
  let last = 0;
  let t = 0;
  const step = (now: number) => {
    start ??= now;
    const elapsed = now === start ? 0 : Math.min(STEP_MAX_MS, now - last);
    const sound = heard();
    const smooth = t + elapsed + (sound === null ? 0 : deckClockFix(elapsed, sound - t - elapsed));
    t = Math.min(total, Math.max(smooth, now - start - LAG_MAX_MS));
    last = now;
    frame(t);
    if (t < total) handle = requestAnimationFrame(step);
    else done();
  };
  frame(0);
  handle = requestAnimationFrame(step);
  return () => cancelAnimationFrame(handle);
}
