import { FAVORITE_SLOTS } from './diary';
import { isFavoriteHidden } from './diary-view';

export interface BackdropTone {
  key: string;
  label: string;
  hue: number;
  saturation: number;
  depth: number;
  lightness: number;
}

export const DEFAULT_BACKDROP_TONE = 'light-gray';
const ACCENT_TONE = 'accent';
export const DEFAULT_BACKDROP_INTENSITY = 90;

export function backdropIntensity(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(100, Math.max(0, value)))
    : DEFAULT_BACKDROP_INTENSITY;
}

const tone = (key: string, label: string, hue: number, saturation: number, depth = 1, lightness = 50): BackdropTone => ({
  key,
  label,
  hue,
  saturation,
  depth,
  lightness,
});

export const BACKDROP_TONES: readonly BackdropTone[] = [
  tone(DEFAULT_BACKDROP_TONE, 'Cinza claro', 0, 0, 1.1, 88),
  tone(ACCENT_TONE, 'Cor do app', 0, 0),
  tone('red', 'Vermelho', 0, 70),
  tone('orange', 'Laranja', 24, 80),
  tone('amber', 'Âmbar', 40, 85),
  tone('yellow', 'Amarelo', 52, 85),
  tone('lime', 'Lima', 78, 70),
  tone('green', 'Verde', 130, 55),
  tone('emerald', 'Esmeralda', 155, 60),
  tone('teal', 'Turquesa', 175, 60),
  tone('cyan', 'Ciano', 192, 70),
  tone('blue', 'Azul', 215, 70),
  tone('indigo', 'Anil', 235, 60),
  tone('violet', 'Violeta', 262, 60),
  tone('purple', 'Roxo', 282, 55),
  tone('magenta', 'Magenta', 305, 60),
  tone('pink', 'Rosa', 330, 65),
  tone('graphite', 'Grafite', 0, 0),
  tone('warm-gray', 'Cinza quente', 30, 14),
  tone('cool-gray', 'Cinza frio', 215, 14),
  tone('sepia', 'Sépia', 32, 38),
  tone('wine', 'Vinho', 345, 55, 0.78),
  tone('forest', 'Floresta', 145, 40, 0.78),
  tone('petrol', 'Petróleo', 195, 55, 0.78),
  tone('navy', 'Marinho', 225, 55, 0.78),
];

export function backdropTone(key: string | null | undefined): BackdropTone {
  return (BACKDROP_TONES.find((entry) => entry.key === key) ?? BACKDROP_TONES.find((entry) => entry.key === ACCENT_TONE))!;
}

export function backdropToneTints(tone: BackdropTone): boolean {
  return tone.key === ACCENT_TONE || tone.saturation > 0;
}

export function backdropToneColor(tone: BackdropTone, accent: string, shade = 1): string {
  return tone.key === ACCENT_TONE ? accent : `hsl(${tone.hue}, ${tone.saturation}%, ${Math.round(tone.lightness * shade)}%)`;
}

export interface SavedCover {
  gameIds: readonly string[] | null;
  tone: string | null;
  framing: unknown;
  intensity: number | null;
  cuts: readonly number[] | null;
}

export function hasProfileCover(saved: SavedCover | null | undefined): boolean {
  return Boolean(saved && [saved.gameIds, saved.tone, saved.framing, saved.intensity, saved.cuts].some((value) => value !== null));
}

export function profileCoverTone(saved: SavedCover | null | undefined): BackdropTone {
  return backdropTone(hasProfileCover(saved) ? saved!.tone : DEFAULT_BACKDROP_TONE);
}

export function profileCoverFollowsFavorites(saved: SavedCover | null | undefined): boolean {
  return hasProfileCover(saved) && saved!.gameIds === null;
}

interface CoverGame {
  id: string;
  image_url?: string | null;
}

export function automaticCover<T extends CoverGame>(
  favorites: ReadonlyArray<{ game: T; position: number | null; hidden?: boolean }>,
  library: readonly T[] = [],
): T[] {
  const pick = (games: readonly T[]) =>
    [...new Map(games.filter((game) => game.image_url?.trim()).map((game) => [game.id, game])).values()].slice(0, FAVORITE_SLOTS);
  const visible = favorites.filter((entry) => !isFavoriteHidden(entry));
  const shown = pick(visible.map((entry) => entry.game));
  if (shown.length) return shown;
  const known = new Set(favorites.map((entry) => entry.game.id));
  return pick(library.filter((game) => !known.has(game.id)));
}

export function profileCoverGames<T extends { id: string }>(
  saved: SavedCover | null | undefined,
  known: readonly T[],
  automatic: readonly T[],
): T[] {
  if (!hasProfileCover(saved) || saved!.gameIds?.length === 0) return [];
  const byId = new Map(known.map((game) => [game.id, game]));
  const picked = (saved!.gameIds ?? []).map((id) => byId.get(id)).filter((game): game is T => Boolean(game));
  return (picked.length ? picked : [...automatic]).slice(0, FAVORITE_SLOTS);
}

export interface BackdropFraming {
  x: number;
  y: number;
  zoom: number;
}

export const FRAMING_ZOOM_MIN = 0.1;
export const FRAMING_ZOOM_MAX = 2.5;
export const DEFAULT_FRAMING: BackdropFraming = { x: 0.5, y: 0.3, zoom: 1 };

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function backdropFraming(map: unknown, gameId: string): BackdropFraming {
  const entry = map && typeof map === 'object' ? (map as Record<string, unknown>)[gameId] : undefined;
  if (!entry || typeof entry !== 'object') return DEFAULT_FRAMING;
  const value = entry as Record<string, unknown>;
  return {
    x: clamp(value.x, 0, 1, DEFAULT_FRAMING.x),
    y: clamp(value.y, 0, 1, DEFAULT_FRAMING.y),
    zoom: clamp(value.zoom, FRAMING_ZOOM_MIN, FRAMING_ZOOM_MAX, DEFAULT_FRAMING.zoom),
  };
}

export function framingToStore(framing: Readonly<Record<string, BackdropFraming>>, gameIds: readonly string[]) {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const stored: Record<string, BackdropFraming> = {};
  for (const id of gameIds) {
    const value = backdropFraming(framing, id);
    if (value.x === DEFAULT_FRAMING.x && value.y === DEFAULT_FRAMING.y && value.zoom === DEFAULT_FRAMING.zoom) continue;
    stored[id] = { x: round(value.x), y: round(value.y), zoom: round(value.zoom) };
  }
  return Object.keys(stored).length ? stored : null;
}
