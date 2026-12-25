export type QuickCardLayout = 'full' | 'window' | 'bleed';

export const QUICK_CARD_RATIO = 63 / 88;
export const QUICK_CARD_FULL_MAX = 0.85;
export const QUICK_CARD_BLEED_FROM = 1.3;

export const QUICK_CARD_PASS_MIN_SPEED = 600;

export function quickCardPassAudible(vx: number, vy: number): boolean {
  return Math.hypot(vx, vy) >= QUICK_CARD_PASS_MIN_SPEED;
}

export function quickCardLayout(coverRatio: number): QuickCardLayout {
  if (!Number.isFinite(coverRatio) || coverRatio <= 0) return 'full';
  if (coverRatio <= QUICK_CARD_FULL_MAX) return 'full';
  return coverRatio >= QUICK_CARD_BLEED_FROM ? 'bleed' : 'window';
}

export function quickCardSeed(gameId: string): number {
  let h = 0x811c9dc5;
  for (const char of gameId) {
    h ^= char.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export const QUICK_CARD_FOILS = ['rainbow', 'cosmos', 'pillar', 'gold', 'reverse', 'prism'] as const;
export type QuickCardFoil = (typeof QUICK_CARD_FOILS)[number];

export interface QuickCardStyle {
  readonly seed: number;
  readonly foil: QuickCardFoil;
  readonly hue: number;
}

export function quickCardStyle(gameId: string): QuickCardStyle {
  const seed = quickCardSeed(gameId);
  return { seed, foil: QUICK_CARD_FOILS[seed % QUICK_CARD_FOILS.length], hue: seed % 360 };
}

const GENRE_HUES: ReadonlyArray<readonly [RegExp, number]> = [
  [/terror|horror|sobreviv/i, 352],
  [/jrpg/i, 238],
  [/rpg/i, 272],
  [/a[cç][aã]o/i, 14],
  [/tiro/i, 204],
  [/aventura/i, 150],
  [/quebra|puzzle|baralho|cartas/i, 40],
  [/estrat/i, 222],
  [/corrida/i, 28],
  [/plataforma/i, 188],
  [/mmo|online/i, 300],
  [/stealth/i, 250],
  [/lgbt/i, 322],
  [/art/i, 176],
];

export function quickCardGenreHue(genre: string): number {
  return GENRE_HUES.find(([pattern]) => pattern.test(genre))?.[1] ?? quickCardSeed(genre) % 360;
}

function clipTitle(title: string, max: number): string {
  if (title.length <= max) return title;
  const cut = title.slice(0, max);
  return (
    cut
      .slice(0, Math.max(cut.lastIndexOf(' '), max - 12))
      .replace(/[\s:–-]+$/, '')
      .replace(/\s+\S{1,3}$/, '')
      .replace(/[\s:–-]+$/, '') + '…'
  );
}

export type QuickCardTitleSize = 's' | 'm' | 'l' | 'xl';

export function quickCardTitle(title: string): { text: string; size: QuickCardTitleSize } {
  const text = clipTitle(title, title.length <= 44 ? 44 : 60);
  const size = title.length <= 14 ? 's' : title.length <= 26 ? 'm' : title.length <= 44 ? 'l' : 'xl';
  return { text, size };
}

export const QUICK_DECK_ENTRANCE = {
  maxCards: 6,
  flipAt: 1040,
  flipDuration: 520,
  flipLift: 0.07,
  burstAt: 1450,
  fanAt: 1500,
  fanDuration: 280,
  topAt: 1560,
  topDuration: 260,
  buttonsAt: 1620,
  buttonsStagger: 50,
  buttonsDuration: 280,
  endAt: 2000,
  reducedDuration: 250,
} as const;

export function quickDeckEntranceCards(pending: number): number {
  return Math.max(0, Math.min(QUICK_DECK_ENTRANCE.maxCards, Math.floor(pending)));
}

export type QuickCardBlend = 'normal' | 'color-dodge' | 'hard-light' | 'soft-light' | 'screen' | 'overlay' | 'multiply';

export interface QuickCardHsl {
  readonly h: number;
  readonly s: number;
  readonly l: number;
  readonly a: number;
}

export type QuickCardColor = string | QuickCardHsl;

export interface QuickCardStop {
  readonly color: QuickCardColor;
  readonly at: number;
  readonly to?: number;
}

export interface QuickCardSpot {
  readonly w: number;
  readonly h: number;
  readonly x: number;
  readonly y: number;
  readonly color: QuickCardColor;
}

export interface QuickCardStar {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly tileW: number;
  readonly tileH: number;
}

export type QuickCardPaint =
  | { readonly kind: 'bands'; readonly angle: number; readonly stops: readonly QuickCardStop[] }
  | { readonly kind: 'linear'; readonly angle: number; readonly stops: readonly QuickCardStop[] }
  | { readonly kind: 'glow'; readonly stops: readonly QuickCardStop[] }
  | { readonly kind: 'spots'; readonly spots: readonly QuickCardSpot[] }
  | { readonly kind: 'stars'; readonly color: QuickCardColor; readonly stars: readonly QuickCardStar[] };

export interface QuickCardFoilLayer {
  readonly blend: QuickCardBlend;
  readonly paints: readonly QuickCardPaint[];
  readonly paintBlend?: QuickCardBlend;
  readonly mx: number;
  readonly my: number;
  readonly o0: number;
  readonly o1: number;
}

export interface QuickCardFoilRecipe {
  readonly art: readonly QuickCardFoilLayer[];
  readonly frame: readonly QuickCardFoilLayer[];
  readonly edge: QuickCardFoilLayer;
  readonly gold: boolean;
}

function hsl(h: number, s: number, l: number, a = 1): QuickCardHsl {
  return { h: ((h % 360) + 360) % 360, s, l, a };
}

function foilLayer(
  blend: QuickCardBlend,
  paints: readonly QuickCardPaint[],
  mx: number,
  my: number,
  o0: number,
  o1: number,
  paintBlend?: QuickCardBlend,
): QuickCardFoilLayer {
  return paintBlend ? { blend, paints, paintBlend, mx, my, o0, o1 } : { blend, paints, mx, my, o0, o1 };
}

function stops(entries: readonly (readonly [QuickCardColor, number, number?])[]): QuickCardStop[] {
  return entries.map(([color, at, to]) => (to === undefined ? { color, at } : { color, at, to }));
}

function bands(angle: number, entries: readonly (readonly [QuickCardColor, number, number?])[]): QuickCardPaint {
  return { kind: 'bands', angle, stops: stops(entries) };
}

function hueBands(h0: number, angle: number, period: number, s: number, l: number, a = 1, steps = 6): QuickCardPaint {
  const entries: [QuickCardColor, number][] = [];
  for (let k = 0; k <= steps; k++) {
    entries.push([hsl(h0 + k * (360 / steps), s, l, a), Number(((k * period) / steps).toFixed(2))]);
  }
  return bands(angle, entries);
}

function stars(seed: number, color: QuickCardColor, sizes: readonly (readonly [number, number, number])[]): QuickCardPaint {
  return {
    kind: 'stars',
    color,
    stars: sizes.map(([tileW, tileH, r], i) => ({
      x: 10 + ((seed >>> (i * 3)) % 80),
      y: 10 + ((seed >>> (i * 5 + 1)) % 80),
      r,
      tileW,
      tileH,
    })),
  };
}

function holoEdge(h: number, angle: number, boosted: boolean): QuickCardFoilLayer {
  const paint = bands(angle, [
    ['#c9ced8', 0],
    [hsl(h, 85, 78), 6],
    ['#f4f6fb', 11],
    [hsl(h + 120, 85, 74), 17],
    ['#aab0bc', 22],
    [hsl(h + 240, 85, 78), 28],
    ['#c9ced8', 34],
  ]);
  return boosted ? foilLayer('normal', [paint], -40, -30, 1, 1) : foilLayer('normal', [paint], -30, -22, 0.85, 1);
}

function seedEdge(h: number, s: number, boosted: boolean): QuickCardFoilLayer {
  return holoEdge(h, 115 + ((s >>> 7) % 40), boosted);
}

const FOIL_BUILDERS: Record<QuickCardFoil, (seed: number) => QuickCardFoilRecipe> = {
  rainbow: (s) => {
    const h = s % 360;
    const a = 112 + ((s >>> 9) % 40);
    const p = 10 + ((s >>> 13) % 6);
    return {
      art: [
        foilLayer('color-dodge', [hueBands(h, a, p, 80, 30)], 30, 22, 0.16, 0.95),
        foilLayer('hard-light', [hueBands(h + 40, a + 12, p * 1.7, 70, 56, 0.8)], 18, 14, 0.05, 0.3),
      ],
      frame: [],
      edge: seedEdge(h, s, false),
      gold: false,
    };
  },
  cosmos: (s) => {
    const h = s % 360;
    return {
      art: [
        foilLayer(
          'screen',
          [stars(s, 'rgba(255,255,255,.95)', [[9, 7.5, 0.8], [14, 12, 1.1], [23, 19, 1.5], [37, 31, 2]])],
          26,
          20,
          0.22,
          1,
        ),
        foilLayer(
          'color-dodge',
          [
            {
              kind: 'spots',
              spots: [
                { w: 26, h: 18, x: 30, y: 35, color: hsl(h, 90, 40) },
                { w: 30, h: 22, x: 70, y: 60, color: hsl(h + 120, 90, 38) },
                { w: 22, h: 26, x: 45, y: 78, color: hsl(h + 230, 90, 40) },
                { w: 20, h: 16, x: 78, y: 22, color: hsl(h + 60, 90, 42) },
              ],
            },
          ],
          -16,
          -12,
          0.12,
          0.9,
        ),
      ],
      frame: [],
      edge: seedEdge(h, s, false),
      gold: false,
    };
  },
  pillar: (s) => {
    const h = s % 360;
    const a = 78 + ((s >>> 9) % 24);
    const p = 2.6 + ((s >>> 14) % 10) / 10;
    const dark = hsl(h, 70, 4);
    const lines = bands(a, [
      [dark, 0],
      [dark, p * 0.55],
      [hsl(h + 30, 100, 55), p * 0.7],
      [hsl(h + 60, 80, 6), p * 0.85],
      [dark, p],
    ]);
    return {
      art: [
        foilLayer('color-dodge', [lines, hueBands(h, a + 90, 30, 100, 50)], 34, 8, 0.18, 0.95, 'multiply'),
        foilLayer('hard-light', [hueBands(h + 90, a - 4, 22, 60, 52, 0.7)], -12, -6, 0.02, 0.12),
      ],
      frame: [],
      edge: seedEdge(h, s, false),
      gold: false,
    };
  },
  gold: (s) => {
    const a = 120 + ((s >>> 9) % 30);
    const p = 22 + ((s >>> 13) % 8);
    const sheen = bands(a, [
      ['#7a5a1c', 0],
      ['#b8902f', p * 0.2],
      ['#fff0bd', p * 0.32],
      ['#c9a04a', p * 0.45],
      ['#80601f', p * 0.7],
      ['#ecd08a', p * 0.86],
      ['#7a5a1c', p],
    ]);
    const edge = bands(a, [
      ['#6e4c12', 0],
      ['#f8e3a0', 8],
      ['#b98a2e', 16],
      ['#fff6d0', 22],
      ['#8a6418', 30],
    ]);
    return {
      art: [
        foilLayer('soft-light', [sheen], 28, 20, 0.5, 0.95),
        foilLayer('screen', [stars(s, 'rgba(255,222,140,.95)', [[10, 8, 1.1], [15, 12, 1.5], [23, 19, 2.1]])], 20, 16, 0.15, 0.95),
      ],
      frame: [],
      edge: foilLayer('normal', [edge], -30, -22, 0.85, 1),
      gold: true,
    };
  },
  reverse: (s) => {
    const h = s % 360;
    const a = 105 + ((s >>> 9) % 50);
    return {
      art: [],
      frame: [
        foilLayer('color-dodge', [hueBands(h, a, 16, 75, 30)], 30, 22, 0.2, 0.95),
        foilLayer('screen', [stars(s, 'rgba(255,255,255,.9)', [[12, 13, 1.1], [19, 21, 1.6]])], 18, 14, 0.15, 0.9),
      ],
      edge: seedEdge(h, s, true),
      gold: false,
    };
  },
  prism: (s) => {
    const h = s % 360;
    const a = 30 + ((s >>> 9) % 30);
    const c = 1.1 + ((s >>> 13) % 5) / 10;
    const hatch = [
      bands(a, [
        ['transparent', 0, c],
        ['rgba(255,255,255,.34)', c, c + 0.16],
      ]),
      bands(a + 90, [
        ['transparent', 0, c * 1.3],
        [hsl(h + 180, 100, 85, 0.3), c * 1.3, c * 1.3 + 0.16],
      ]),
    ];
    return {
      art: [
        foilLayer('color-dodge', [hueBands(h, a + 70, 34, 80, 32, 1, 8)], 24, 30, 0.15, 0.95),
        foilLayer('hard-light', hatch, -20, -20, 0.02, 0.34),
      ],
      frame: [],
      edge: seedEdge(h, s, false),
      gold: false,
    };
  },
};

export function quickCardFoilRecipe(foil: QuickCardFoil, seed: number): QuickCardFoilRecipe {
  return FOIL_BUILDERS[foil](seed);
}

export const QUICK_CARD_GLARE: readonly QuickCardFoilLayer[] = [
  foilLayer(
    'overlay',
    [
      {
        kind: 'glow',
        stops: stops([
          ['rgb(255 255 255 / 0.95)', 0],
          ['rgb(255 255 255 / 0.45)', 9],
          ['rgb(255 255 255 / 0)', 26],
        ]),
      },
    ],
    22,
    22,
    0,
    0.9,
  ),
  foilLayer(
    'screen',
    [
      {
        kind: 'glow',
        stops: stops([
          ['rgb(255 255 255 / 0.34)', 0],
          ['rgb(255 255 255 / 0.1)', 10],
          ['rgb(255 255 255 / 0)', 22],
        ]),
      },
    ],
    22,
    22,
    0,
    0.8,
  ),
];

export const QUICK_CARD_BACK: {
  readonly art: readonly QuickCardFoilLayer[];
  readonly sweep: QuickCardFoilLayer;
  readonly edge: QuickCardFoilLayer;
} = {
  art: [
    foilLayer(
      'color-dodge',
      [
        bands(118, [
          ['#3b2f86', 0],
          ['#0f5c57', 4.5],
          ['#8a3229', 9],
          ['#8c5f12', 13.5],
          ['#3b2f86', 18],
        ]),
      ],
      30,
      22,
      0.2,
      0.95,
    ),
    foilLayer('screen', [stars(7, 'rgba(255,255,255,.9)', [[9, 7.5, 0.8], [15, 12, 1.1], [26, 21, 1.6]])], -22, -18, 0.25, 0.95),
  ],
  sweep: foilLayer(
    'overlay',
    [
      {
        kind: 'linear',
        angle: 115,
        stops: stops([
          ['rgba(255,255,255,0)', 40],
          ['rgba(255,255,255,.55)', 50],
          ['rgba(255,255,255,0)', 60],
        ]),
      },
    ],
    40,
    10,
    0.15,
    0.9,
  ),
  edge: holoEdge(250, 125, false),
};

export function quickCardEnamel(hue: number, gold: boolean): { readonly hi: QuickCardColor; readonly lo: QuickCardColor } {
  return gold ? { hi: '#6b4a14', lo: '#24170a' } : { hi: hsl(hue, 55, 34), lo: hsl(hue, 62, 12) };
}
