export type QuickCardLayout = 'full' | 'window' | 'bleed';

export const QUICK_CARD_RATIO = 63 / 88;
export const QUICK_CARD_FULL_MAX = 0.85;
export const QUICK_CARD_BLEED_FROM = 1.3;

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
  dealStart: 40,
  dealStagger: 65,
  dealDuration: 340,
  flipAt: 720,
  flipDuration: 520,
  flipLift: 0.07,
  fanAt: 1150,
  fanDuration: 280,
  topAt: 1180,
  topDuration: 260,
  buttonsAt: 1210,
  buttonsStagger: 50,
  buttonsDuration: 280,
  reducedDuration: 250,
} as const;

export function quickDeckEntranceCards(pending: number): number {
  return Math.max(0, Math.min(QUICK_DECK_ENTRANCE.maxCards, Math.floor(pending)));
}
