// The palette of the profile backdrop. A profile stores the key (profiles.backdrop_tone), never a
// color, so these values can be tuned without touching data. "accent" follows the app's own brand
// color, whatever it is; an unknown or missing key falls back to it.

export interface BackdropTone {
  key: string;
  label: string;
  /** Hue (degrees) and saturation (%) the covers are tinted with; ignored for "accent". */
  hue: number;
  saturation: number;
  /** Extra darkening for the deep tones (1 = none). */
  depth: number;
}

export const DEFAULT_BACKDROP_TONE = 'accent';
/** How strongly the covers take the tone, 0 (gray) to 100 (fully tinted); null in the database. */
export const DEFAULT_BACKDROP_INTENSITY = 90;

/** A stored intensity, clamped to 0–100 and rounded; the default when missing or invalid. */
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
  // Around the hue wheel.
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
  // Neutrals.
  tone('graphite', 'Grafite', 0, 0),
  tone('warm-gray', 'Cinza quente', 30, 14),
  tone('cool-gray', 'Cinza frio', 215, 14),
  tone('sepia', 'Sépia', 32, 38),
  // Deep tones.
  tone('wine', 'Vinho', 345, 55, 0.78),
  tone('forest', 'Floresta', 145, 40, 0.78),
  tone('petrol', 'Petróleo', 195, 55, 0.78),
  tone('navy', 'Marinho', 225, 55, 0.78),
];

/** The palette entry for a stored key; the app's accent for a missing or retired key. */
export function backdropTone(key: string | null | undefined): BackdropTone {
  return BACKDROP_TONES.find((entry) => entry.key === key) ?? BACKDROP_TONES[0];
}

/**
 * The games a backdrop shows: the chosen ids that are still favorites, in the chosen order, or the
 * highlights when nothing was chosen (or nothing chosen is left). At most five.
 */
export function backdropGames<T extends { id: string }>(
  chosen: readonly string[] | null | undefined,
  favorites: readonly T[],
  highlights: readonly T[],
): T[] {
  const byId = new Map(favorites.map((game) => [game.id, game]));
  const picked = (chosen || []).map((id) => byId.get(id)).filter((game): game is T => Boolean(game));
  return (picked.length ? picked : [...highlights]).slice(0, 5);
}

/** How one cover sits in its backdrop panel: the focal point (0–1 each way) and the zoom. */
export interface BackdropFraming {
  x: number;
  y: number;
  zoom: number;
}

export const FRAMING_ZOOM_MIN = 1;
export const FRAMING_ZOOM_MAX = 2.5;
/** The automatic framing: centered, a little above the middle (titles and faces sit high). */
export const DEFAULT_FRAMING: BackdropFraming = { x: 0.5, y: 0.3, zoom: 1 };

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** One game's framing from the stored map, clamped; the automatic framing when missing or invalid. */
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

/**
 * The map to store for the games a backdrop shows: rounded values, only for games whose framing
 * differs from the automatic one; null when none does.
 */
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
