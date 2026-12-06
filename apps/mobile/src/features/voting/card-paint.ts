import type { QuickCardFoil, QuickCardLayout } from '@clube-do-jogo/domain';

export type CardBlend = 'color-dodge' | 'hard-light' | 'soft-light' | 'screen' | 'overlay' | 'normal';
export type CardTexture = 'stars' | 'hatch';

export interface FoilLayer {
  readonly blend: CardBlend;
  readonly gradient?: string;
  readonly texture?: CardTexture;
  readonly tint?: string;
  readonly mx: number;
  readonly my: number;
  readonly o0: number;
  readonly o1: number;
}

export interface FoilPaint {
  readonly art: readonly FoilLayer[];
  readonly under: readonly FoilLayer[];
  readonly band: readonly FoilLayer[];
  readonly edge: FoilLayer;
  readonly gold: boolean;
}

function channel(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

export function hsl(hue: number, saturation: number, lightness: number, alpha = 1): string {
  const h = (((hue % 360) + 360) % 360) / 360;
  const s = saturation / 100;
  const l = lightness / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const part = (t: number) => {
    const k = ((t % 1) + 1) % 1;
    if (k < 1 / 6) return p + (q - p) * 6 * k;
    if (k < 1 / 2) return q;
    if (k < 2 / 3) return p + (q - p) * (2 / 3 - k) * 6;
    return p;
  };
  return `rgba(${channel(part(h + 1 / 3))}, ${channel(part(h))}, ${channel(part(h - 1 / 3))}, ${Number(alpha.toFixed(3))})`;
}

export function repeatingLinear(angle: number, stops: ReadonlyArray<readonly [string, number]>): string {
  const period = stops[stops.length - 1][1];
  if (!(period > 0)) return `linear-gradient(${angle}deg, ${stops.map(([color]) => color).join(', ')})`;
  const expanded: string[] = [];
  for (let start = 0; start < 100; start += period) {
    for (const [color, offset] of stops) {
      const at = start + offset;
      if (at > 100 + period) break;
      expanded.push(`${color} ${Number(at.toFixed(2))}%`);
    }
  }
  return `linear-gradient(${angle}deg, ${expanded.join(', ')})`;
}

export function hueBands(hue: number, angle: number, period: number, saturation: number, lightness: number, alpha = 1, steps = 6): string {
  const stops: Array<readonly [string, number]> = [];
  for (let k = 0; k <= steps; k++) stops.push([hsl(hue + k * (360 / steps), saturation, lightness, alpha), (k * period) / steps]);
  return repeatingLinear(angle, stops);
}

export function edgeGradient(hue: number, angle: number): string {
  return repeatingLinear(angle, [
    ['#c9ced8', 0],
    [hsl(hue, 85, 78), 6],
    ['#f4f6fb', 11],
    [hsl(hue + 120, 85, 74), 17],
    ['#aab0bc', 22],
    [hsl(hue + 240, 85, 78), 28],
    ['#c9ced8', 34],
  ]);
}

const layer = (blend: CardBlend, paint: Pick<FoilLayer, 'gradient' | 'texture' | 'tint'>, mx: number, my: number, o0: number, o1: number): FoilLayer => ({ blend, ...paint, mx, my, o0, o1 });

const edgeLayer = (gradient: string, boost = false): FoilLayer => layer('normal', { gradient }, boost ? -40 : -30, boost ? -30 : -22, boost ? 1 : 0.85, 1);

export function foilPaint(foil: QuickCardFoil, seed: number, layout: QuickCardLayout): FoilPaint {
  const h = seed % 360;
  const edge = edgeLayer(edgeGradient(h, 115 + ((seed >>> 7) % 40)));
  const plain = { art: [], under: [], band: [], edge, gold: false };
  switch (foil) {
    case 'rainbow': {
      const a = 112 + ((seed >>> 9) % 40);
      const p = 10 + ((seed >>> 13) % 6);
      return {
        ...plain,
        art: [
          layer('color-dodge', { gradient: hueBands(h, a, p, 80, 30) }, 30, 22, 0.16, 0.95),
          layer('hard-light', { gradient: hueBands(h + 40, a + 12, p * 1.7, 70, 56, 0.8) }, 18, 14, 0.05, 0.3),
        ],
      };
    }
    case 'cosmos':
      return {
        ...plain,
        art: [
          layer('screen', { texture: 'stars' }, 26, 20, 0.22, 1),
          layer('color-dodge', {
            gradient: [
              `radial-gradient(ellipse 26% 18% at 30% 35%, ${hsl(h, 90, 40)}, transparent)`,
              `radial-gradient(ellipse 30% 22% at 70% 60%, ${hsl(h + 120, 90, 38)}, transparent)`,
              `radial-gradient(ellipse 22% 26% at 45% 78%, ${hsl(h + 230, 90, 40)}, transparent)`,
              `radial-gradient(ellipse 20% 16% at 78% 22%, ${hsl(h + 60, 90, 42)}, transparent)`,
            ].join(', '),
          }, -16, -12, 0.12, 0.9),
        ],
      };
    case 'pillar': {
      const a = 78 + ((seed >>> 9) % 24);
      const p = 2.6 + ((seed >>> 14) % 10) / 10;
      const dark = hsl(h, 70, 4);
      return {
        ...plain,
        art: [
          layer('color-dodge', { gradient: repeatingLinear(a, [[dark, 0], [dark, p * 0.55], [hsl(h + 30, 100, 55), p * 0.7], [hsl(h + 60, 80, 6), p * 0.85], [dark, p]]) }, 34, 8, 0.18, 0.95),
          layer('hard-light', { gradient: hueBands(h + 90, a - 4, 22, 60, 52, 0.7) }, -12, -6, 0.02, 0.12),
        ],
      };
    }
    case 'gold': {
      const a = 120 + ((seed >>> 9) % 30);
      const p = 22 + ((seed >>> 13) % 8);
      return {
        ...plain,
        gold: true,
        art: [
          layer('soft-light', { gradient: repeatingLinear(a, [['#7a5a1c', 0], ['#b8902f', p * 0.2], ['#fff0bd', p * 0.32], ['#c9a04a', p * 0.45], ['#80601f', p * 0.7], ['#ecd08a', p * 0.86], ['#7a5a1c', p]]) }, 28, 20, 0.5, 0.95),
          layer('screen', { texture: 'stars', tint: 'rgb(255, 222, 140)' }, 20, 16, 0.15, 0.95),
        ],
        edge: edgeLayer(repeatingLinear(a, [['#6e4c12', 0], ['#f8e3a0', 8], ['#b98a2e', 16], ['#fff6d0', 22], ['#8a6418', 30]])),
      };
    }
    case 'reverse': {
      const a = 105 + ((seed >>> 9) % 50);
      const frame = [
        layer('color-dodge', { gradient: hueBands(h, a, 16, 75, 30) }, 30, 22, 0.2, 0.95),
        layer('screen', { texture: 'stars' }, 18, 14, 0.15, 0.9),
      ];
      return {
        ...plain,
        under: layout === 'full' ? [] : frame,
        band: layout === 'full' ? frame : [],
        edge: edgeLayer(edge.gradient ?? '', true),
      };
    }
    case 'prism': {
      const a = 30 + ((seed >>> 9) % 30);
      return {
        ...plain,
        art: [
          layer('color-dodge', { gradient: hueBands(h, a + 70, 34, 80, 32, 1, 8) }, 24, 30, 0.15, 0.95),
          layer('hard-light', { texture: 'hatch', tint: hsl(h + 180, 100, 85) }, -20, -20, 0.02, 0.34),
        ],
      };
    }
  }
}

export const backFoil: Pick<FoilPaint, 'art' | 'edge'> = {
  art: [
    layer('color-dodge', { gradient: repeatingLinear(118, [['#3b2f86', 0], ['#0f5c57', 4.5], ['#8a3229', 9], ['#8c5f12', 13.5], ['#3b2f86', 18]]) }, 30, 22, 0.2, 0.95),
    layer('screen', { texture: 'stars' }, -22, -18, 0.25, 0.95),
    layer('overlay', { gradient: 'linear-gradient(115deg, rgba(255,255,255,0) 40%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0) 60%)' }, 40, 10, 0.15, 0.9),
  ],
  edge: edgeLayer(edgeGradient(250, 125)),
};

export const GLARE: readonly FoilLayer[] = [
  layer('overlay', { gradient: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.45) 9%, rgba(255,255,255,0) 26%)' }, 22, 22, 0, 0.9),
  layer('screen', { gradient: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.1) 10%, rgba(255,255,255,0) 22%)' }, 22, 22, 0, 0.8),
];

export function cardTilt(dx: number, dy: number, width: number, height: number): { nx: number; ny: number } {
  'worklet';
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  return { nx: clamp(dx / Math.max(1, width * 0.55)), ny: clamp(dy / Math.max(1, height * 0.5)) };
}

export function tiltMagnitude(nx: number, ny: number): number {
  'worklet';
  return Math.min(1, Math.hypot(nx, ny) * 1.25);
}

export function enamel(hue: number, gold: boolean): { high: string; low: string } {
  return gold ? { high: '#6b4a14', low: '#24170a' } : { high: hsl(hue, 55, 34), low: hsl(hue, 62, 12) };
}

export function genreTagPaint(hue: number): { fill: string; edge: string } {
  return {
    fill: `linear-gradient(100deg, rgba(255,255,255,0) 22%, rgba(255,255,255,0.26) 36%, rgba(255,255,255,0) 50%), linear-gradient(180deg, ${hsl(hue, 74, 54)} 0%, ${hsl(hue, 70, 40)} 52%, ${hsl(hue, 76, 27)} 100%)`,
    edge: hsl(hue, 100, 84, 0.9),
  };
}

export function hoursLabel(hours: number): string {
  return `${Math.max(1, Math.round(hours))} h`;
}
