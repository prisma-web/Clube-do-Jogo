export interface BackdropTone {
  key: string;
  label: string;
  hue: number;
  saturation: number;
  depth: number;
}

export const DEFAULT_BACKDROP_TONE = 'accent';
export const DEFAULT_BACKDROP_INTENSITY = 90;

export function backdropIntensity(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(100, Math.max(0, value)))
    : DEFAULT_BACKDROP_INTENSITY;
}

const tone = (key: string, label: string, hue: number, saturation: number, depth = 1): BackdropTone => ({
  key,
  label,
  hue,
  saturation,
  depth,
});

export const BACKDROP_TONES: readonly BackdropTone[] = [
  tone('accent', 'Cor do app', 0, 0),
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
  return BACKDROP_TONES.find((entry) => entry.key === key) ?? BACKDROP_TONES[0];
}

export function backdropGames<T extends { id: string }>(
  chosen: readonly string[] | null | undefined,
  favorites: readonly T[],
  highlights: readonly T[],
): T[] {
  const byId = new Map(favorites.map((game) => [game.id, game]));
  const picked = (chosen || []).map((id) => byId.get(id)).filter((game): game is T => Boolean(game));
  return (picked.length ? picked : [...highlights]).slice(0, 5);
}

export interface BackdropFraming {
  x: number;
  y: number;
  zoom: number;
}

export const FRAMING_ZOOM_MIN = 1;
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

function seededRandom(seed: string) {
  let state = [...seed].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761) >>> 0, 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function backdropCuts(count: number, seed: string): number[] {
  const next = seededRandom(seed);
  const first = next() < 0.5 ? 1 : -1;
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => (index % 2 ? -first : first) * (0.45 + next() * 1.1));
}
