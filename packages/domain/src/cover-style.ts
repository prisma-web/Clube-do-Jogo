import { backdropLevel } from './backdrop-layout';
import {
  BACKDROP_TONES,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_BACKDROP_TONE,
  backdropFraming,
  backdropIntensity,
  backdropTone,
  backdropToneColor,
  backdropToneTints,
  framingToStore,
  profileCoverTone,
  type BackdropFraming,
  type BackdropTone,
  type SavedCover,
} from './backdrop-tones';
import { COVER_SAMPLE_SIZE } from './blurhash';
import { parseColor } from './contrast';
import { coverTone, type CoverTone } from './cover-tone';
import { DEFAULT_THEME, themes, type ThemeId } from './themes';
import { themeTokenDefaults, themeTokens } from './theme-tokens';

export const ORIGINAL_COLORS = 'original';
export const COVER_CONTRAST_DEFAULT = 50;
export const COVER_WHOLE_KEY = '*';

export interface CoverLook {
  color: string;
  intensity: number;
  contrast: number;
}

export type CoverLookPatch = Partial<CoverLook>;

export interface CoverStyle {
  whole: CoverLook;
  items: Readonly<Record<string, CoverLookPatch>>;
}

export interface CoverEntry {
  x?: number;
  y?: number;
  zoom?: number;
  tone?: string;
  intensity?: number;
  contrast?: number;
  light?: number;
}

export type CoverEntries = Record<string, CoverEntry>;

export const DEFAULT_COVER_LOOK: CoverLook = { color: DEFAULT_BACKDROP_TONE, intensity: DEFAULT_BACKDROP_INTENSITY, contrast: COVER_CONTRAST_DEFAULT };

export function isCoverColor(value: unknown): value is string {
  return typeof value === 'string' && (value === ORIGINAL_COLORS || BACKDROP_TONES.some((tone) => tone.key === value));
}

const percent = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : undefined;

const unit = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined;

function entryOf(map: unknown, key: string): Record<string, unknown> | null {
  const entry = map && typeof map === 'object' ? (map as Record<string, unknown>)[key] : undefined;
  return entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
}

function patchOf(entry: Record<string, unknown> | null): CoverLookPatch {
  if (!entry) return {};
  const patch: CoverLookPatch = {};
  if (isCoverColor(entry.tone)) patch.color = entry.tone;
  const intensity = percent(entry.intensity);
  if (intensity !== undefined) patch.intensity = intensity;
  const contrast = percent(entry.contrast);
  if (contrast !== undefined) patch.contrast = contrast;
  return patch;
}

export function coverStyle(saved: SavedCover | null | undefined): CoverStyle {
  const map = saved?.framing;
  const whole = patchOf(entryOf(map, COVER_WHOLE_KEY));
  const items: Record<string, CoverLookPatch> = {};
  if (map && typeof map === 'object') {
    for (const key of Object.keys(map)) {
      if (key === COVER_WHOLE_KEY) continue;
      const patch = patchOf(entryOf(map, key));
      if (Object.keys(patch).length) items[key] = patch;
    }
  }
  return {
    whole: {
      color: whole.color ?? profileCoverTone(saved).key,
      intensity: whole.intensity ?? backdropIntensity(saved?.intensity),
      contrast: whole.contrast ?? COVER_CONTRAST_DEFAULT,
    },
    items,
  };
}

export function coverItemLook(style: CoverStyle, id: string | null | undefined): CoverLook {
  const patch = id ? style.items[id] : undefined;
  return patch ? { ...style.whole, ...patch } : style.whole;
}

export function coverItemOwnsLook(style: CoverStyle, id: string): boolean {
  return Boolean(style.items[id] && Object.keys(style.items[id]).length);
}

export type CoverScope = 'whole' | 'item';

export function coverRestyle(style: CoverStyle, scope: CoverScope, id: string | null, change: CoverLookPatch): CoverStyle {
  if (scope === 'whole' || !id) {
    const items: Record<string, CoverLookPatch> = {};
    for (const [key, patch] of Object.entries(style.items)) {
      const kept = Object.fromEntries(Object.entries(patch).filter(([field]) => !(field in change))) as CoverLookPatch;
      if (Object.keys(kept).length) items[key] = kept;
    }
    return { whole: { ...style.whole, ...change }, items };
  }
  return { ...style, items: { ...style.items, [id]: { ...style.items[id], ...change } } };
}

export function coverFollowWhole(style: CoverStyle, id: string, fields: ReadonlyArray<keyof CoverLook>): CoverStyle {
  const current = style.items[id];
  if (!current) return style;
  const kept = Object.fromEntries(Object.entries(current).filter(([field]) => !fields.includes(field as keyof CoverLook))) as CoverLookPatch;
  const items = { ...style.items };
  if (Object.keys(kept).length) items[id] = kept;
  else delete items[id];
  return { ...style, items };
}

export function coverLights(map: unknown): Record<string, number> {
  const lights: Record<string, number> = {};
  if (!map || typeof map !== 'object') return lights;
  for (const key of Object.keys(map)) {
    const light = unit(entryOf(map, key)?.light);
    if (light !== undefined && key !== COVER_WHOLE_KEY) lights[key] = light;
  }
  return lights;
}

const round = (value: number, places = 1000) => Math.round(value * places) / places;

export function coverEntriesToStore(
  gameIds: readonly string[],
  framing: Readonly<Record<string, BackdropFraming>>,
  style: CoverStyle,
  lights: Readonly<Record<string, number>> = {},
): { tone: string; intensity: number | null; framing: CoverEntries | null } {
  const stored: CoverEntries = {};
  const whole: CoverEntry = {};
  const original = style.whole.color === ORIGINAL_COLORS;
  if (original) whole.tone = ORIGINAL_COLORS;
  if (style.whole.contrast !== COVER_CONTRAST_DEFAULT) whole.contrast = style.whole.contrast;
  if (Object.keys(whole).length) stored[COVER_WHOLE_KEY] = whole;
  const places = framingToStore(framing, gameIds) ?? {};
  for (const id of gameIds) {
    const entry: CoverEntry = { ...places[id] };
    const patch = style.items[id] ?? {};
    if (patch.color !== undefined && patch.color !== style.whole.color) entry.tone = patch.color;
    if (patch.intensity !== undefined && patch.intensity !== style.whole.intensity) entry.intensity = patch.intensity;
    if (patch.contrast !== undefined && patch.contrast !== style.whole.contrast) entry.contrast = patch.contrast;
    const light = unit(lights[id]);
    if (light !== undefined) entry.light = round(light);
    if (Object.keys(entry).length) stored[id] = entry;
  }
  return {
    tone: original ? DEFAULT_BACKDROP_TONE : style.whole.color,
    intensity: style.whole.intensity === DEFAULT_BACKDROP_INTENSITY ? null : style.whole.intensity,
    framing: Object.keys(stored).length ? stored : null,
  };
}

export interface CoverPalette {
  accent: string;
  bg: string;
  dark: boolean;
}

export function coverPalette(theme: ThemeId | null | undefined): CoverPalette {
  const id = theme ?? DEFAULT_THEME;
  const colors = { ...themeTokenDefaults.colors, ...themeTokens[id]?.colors } as Record<string, string | number | undefined>;
  const scheme = themes.find((entry) => entry.id === id)?.scheme ?? 'dark';
  return { accent: String(colors.accent), bg: String(colors.bg), dark: scheme !== 'light' };
}

export type Rgb = readonly [number, number, number];

export interface CoverGrade {
  saturation: number;
  brightness: number;
  contrast: number;
  tone: BackdropTone | null;
  tint: string | null;
  tintRgb: Rgb | null;
  tintAmount: number;
}

export const COVER_CONTRAST_SPAN = { soft: 0.8, strong: 1.8 } as const;

export function coverContrastFactor(contrast: number): number {
  const share = (percent(contrast) ?? COVER_CONTRAST_DEFAULT) / 100;
  return round(COVER_CONTRAST_SPAN.soft + (COVER_CONTRAST_SPAN.strong - COVER_CONTRAST_SPAN.soft) * share, 10000);
}

export function coverLevel(luminance: number | null | undefined, contrast: number): number {
  const level = backdropLevel(luminance === null || luminance === undefined ? null : { luminance });
  const weight = Math.min(1, ((percent(contrast) ?? COVER_CONTRAST_DEFAULT) / COVER_CONTRAST_DEFAULT));
  return 1 + (level - 1) * weight;
}

export function coverGrade(look: CoverLook, luminance: number | null | undefined, accent: string): CoverGrade {
  const tone = look.color === ORIGINAL_COLORS ? null : backdropTone(look.color);
  const tints = Boolean(tone && backdropToneTints(tone) && look.intensity > 0);
  const tint = tints && tone ? backdropToneColor(tone, accent) : null;
  const parsed = tint ? parseColor(tint) : null;
  return {
    saturation: tone ? 0 : 1,
    brightness: coverLevel(luminance, look.contrast) * (tone?.depth ?? 1),
    contrast: coverContrastFactor(look.contrast),
    tone,
    tint,
    tintRgb: parsed ? [parsed.r / 255, parsed.g / 255, parsed.b / 255] : null,
    tintAmount: tints ? look.intensity / 100 : 0,
  };
}

export function coverCssFilter(grade: CoverGrade): string {
  const parts = [`grayscale(${1 - grade.saturation})`, `brightness(${grade.brightness.toFixed(2)})`, `contrast(${grade.contrast})`];
  return parts.join(' ');
}

export const COVER_LIFT: Rgb = [11 / 255, 28 / 255, 34 / 255];
const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

export function coverColorMatrix(grade: CoverGrade, dim = 1): number[] {
  const { contrast, brightness, saturation, tintRgb: tint, tintAmount: amount } = grade;
  const gain = contrast * brightness * dim;
  const offset = 0.5 * (1 - contrast) * dim;
  const tintLuma = tint ? Math.max(0.04, LUMA[0] * tint[0] + LUMA[1] * tint[1] + LUMA[2] * tint[2]) : 1;
  const rows: number[] = [];
  for (let k = 0; k < 3; k++) {
    const factor = tint ? 1 - amount + (amount * tint[k]) / tintLuma : 1;
    const keep = 1 - COVER_LIFT[k];
    for (let j = 0; j < 3; j++) {
      const mix = saturation * (j === k ? 1 : 0) + (1 - saturation) * LUMA[j];
      rows.push(factor * gain * mix * keep);
    }
    rows.push(0, factor * offset * keep + COVER_LIFT[k]);
  }
  rows.push(0, 0, 0, 1, 0);
  return rows;
}

export const COVER_SAMPLE_READ = { width: 96, height: 128 } as const;

export function coverToneOfPixels(rgba: ArrayLike<number>, width: number, height: number): CoverTone | null {
  const { width: columns, height: rows } = COVER_SAMPLE_SIZE;
  if (!(width > 0 && height > 0) || rgba.length < width * height * 4) return null;
  const out = new Uint8ClampedArray(columns * rows * 4);
  for (let row = 0; row < rows; row++) {
    const top = Math.floor((row * height) / rows);
    const bottom = Math.max(top + 1, Math.floor(((row + 1) * height) / rows));
    for (let column = 0; column < columns; column++) {
      const left = Math.floor((column * width) / columns);
      const right = Math.max(left + 1, Math.floor(((column + 1) * width) / columns));
      const sum = [0, 0, 0, 0];
      let count = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const at = (y * width + x) * 4;
          for (let channel = 0; channel < 4; channel++) sum[channel] += rgba[at + channel];
          count++;
        }
      }
      const at = (row * columns + column) * 4;
      for (let channel = 0; channel < 4; channel++) out[at + channel] = sum[channel] / count;
    }
  }
  return coverTone(out);
}

export interface CoverPanel {
  id: string;
  title: string;
  url: string;
  framing: BackdropFraming;
  look: CoverLook;
  light: number | null;
}

export function coverPanels(
  games: ReadonlyArray<{ id: string; title?: string; image_url?: string | null }>,
  style: CoverStyle,
  framing: unknown,
  lights: Readonly<Record<string, number>> = {},
): CoverPanel[] {
  return games.flatMap((game) => {
    const url = game.image_url?.trim();
    if (!url) return [];
    return [{ id: game.id, title: game.title ?? '', url, framing: backdropFraming(framing, game.id), look: coverItemLook(style, game.id), light: lights[game.id] ?? null }];
  });
}
