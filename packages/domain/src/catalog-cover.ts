import { normalizeAvatarCrop } from './avatar';
import type { AvatarCrop } from './types';

export const MIN_EDITIONS = 2;
export const MAX_EDITIONS = 5;

export type CoverOrientation = 'vertical' | 'horizontal' | 'square' | 'unknown';
export type CoverHints = { id: string; version: string | null; editions: number; contain: boolean };

export function coverOrientation(width?: number | null, height?: number | null): CoverOrientation {
  if (!(Number(width) > 0 && Number(height) > 0)) return 'unknown';
  if (Number(height) > Number(width) * 1.15) return 'vertical';
  return Number(width) > Number(height) * 1.15 ? 'horizontal' : 'square';
}

export const shouldContain = (width: number, height: number) =>
  width > 0 && height > 0 && width / height > 0.82;

export type CoverFit = 'cover' | 'contain';
export type CoverTier = 'thumb' | 'card' | 'hero';

export const COVER_THUMB_MAX = 120;
const MIN_ASPECT = 0.2;
const MAX_ASPECT = 5;
const CONTAIN_MIN = 0.82;
const ASPECT_PARAM = /[?&]ar=(\d{1,2}(?:\.\d{1,4})?)(?=[&#]|$)/;

export function coverAspectParam(width?: number | null, height?: number | null): string | null {
  const w = Number(width), h = Number(height);
  if (!(w > 0 && h > 0)) return null;
  const aspect = Math.round((w / h) * 1000) / 1000;
  return aspect >= MIN_ASPECT && aspect <= MAX_ASPECT ? String(aspect) : null;
}

export function coverAspect(src: unknown): number | null {
  if (typeof src !== 'string') return null;
  const match = ASPECT_PARAM.exec(src);
  const aspect = match ? Number(match[1]) : NaN;
  return aspect >= MIN_ASPECT && aspect <= MAX_ASPECT ? aspect : null;
}

export function withCoverAspect(url: string, aspect: string | null): string {
  if (!aspect || ASPECT_PARAM.test(url)) return url;
  const hash = url.indexOf('#');
  const base = hash < 0 ? url : url.slice(0, hash);
  const rest = hash < 0 ? '' : url.slice(hash);
  return `${base}${base.includes('?') ? '&' : '?'}ar=${aspect}${rest}`;
}

export function coverFit(aspect: number | null | undefined, frame = 3 / 4): CoverFit | null {
  const value = Number(aspect);
  if (!(value > 0)) return null;
  return value > Math.max(CONTAIN_MIN, frame * 1.1) ? 'contain' : 'cover';
}

export function coverTier(width: number | null | undefined, hero = false): CoverTier {
  if (hero) return 'hero';
  return Number(width) > 0 && Number(width) < COVER_THUMB_MAX ? 'thumb' : 'card';
}

export type CatalogVariantWidth = 200 | 400 | 640;
export const COVER_VARIANT_WIDTHS = [200, 400] as const;
export const SCREENSHOT_VARIANT_WIDTH = 640;
const COVER_ORIGINAL_WIDTH = 600;
const SCREENSHOT_ORIGINAL_WIDTH = 1280;
const DENSE_RATIO = 2.5;
const DENSE_COVER_MAX = 200;
const DENSE_THUMB_PIXELS = 220;
export const DENSE_PHONE_MEDIA = `(max-width: 440px) and (min-resolution: ${DENSE_RATIO}dppx)`;

const CATALOG_ORIGINAL = /(^|\/)(catalog\/(?:covers|screenshots)\/[0-9a-f]{64})\.webp(?=[?#]|$)/;

export function catalogVariantUrl(url: string, width: CatalogVariantWidth): string {
  if (typeof url !== 'string') return url;
  return url.replace(CATALOG_ORIGINAL, (_, lead: string, path: string) => `${lead}${path}.w${width}.webp`);
}

export function isCatalogOriginal(url: unknown): boolean {
  return typeof url === 'string' && CATALOG_ORIGINAL.test(url);
}

export function coverVariantWidth(cssWidth: number | null | undefined, pixelRatio = 1): 200 | 400 | null {
  const width = Number(cssWidth);
  const ratio = Number(pixelRatio) > 0 ? Number(pixelRatio) : 1;
  const need = width * ratio;
  if (!(need > 0)) return null;
  const dense = ratio >= DENSE_RATIO;
  if (need <= (dense ? DENSE_THUMB_PIXELS : 200)) return 200;
  return need <= 400 || (dense && width <= DENSE_COVER_MAX) ? 400 : null;
}

const isScreenshot = (url: string) => /(^|\/)catalog\/screenshots\//.test(url);

export type CatalogImageSet = { src: string; srcSet: string };

export function catalogImageSet(url: unknown): CatalogImageSet | null {
  if (typeof url !== 'string' || !isCatalogOriginal(url)) return null;
  const at = (width: CatalogVariantWidth) => catalogVariantUrl(url, width);
  return isScreenshot(url)
    ? { src: at(640), srcSet: `${at(640)} 640w, ${url} ${SCREENSHOT_ORIGINAL_WIDTH}w` }
    : { src: at(400), srcSet: `${at(200)} 200w, ${at(400)} 400w, ${url} ${COVER_ORIGINAL_WIDTH}w` };
}

export function smallestCatalogImage(url: string): string {
  return catalogImageFor(url, 1);
}

export function catalogImageFor(url: string, cssWidth: number | null | undefined, pixelRatio = 1): string {
  if (!isCatalogOriginal(url)) return url;
  const width = isScreenshot(url)
    ? Number(cssWidth) > 0 && Number(cssWidth) * pixelRatio <= SCREENSHOT_VARIANT_WIDTH ? SCREENSHOT_VARIANT_WIDTH : null
    : coverVariantWidth(cssWidth, pixelRatio);
  return width ? catalogVariantUrl(url, width) : url;
}

export function avatarImageWidth(url: string | null | undefined, cssSize: number, crop: Partial<AvatarCrop> | null | undefined): number {
  const wide = url && isScreenshot(url) ? 16 / 9 : 1;
  return Math.ceil(cssSize * normalizeAvatarCrop(crop).zoom * wide);
}

const LOCAL_COVER = /^\/api\/local-catalog\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/cover(?:\?([^#]*))?$/i;

export function localCoverUrl(
  id: string,
  options: { version?: string | number | null; editions?: number; contain?: boolean } = {},
) {
  const query = new URLSearchParams();
  if (options.version !== undefined && options.version !== null) query.set('v', String(options.version));
  const editions = Math.min(MAX_EDITIONS, Math.trunc(Number(options.editions) || 0));
  if (editions >= MIN_EDITIONS) query.set('editions', String(editions));
  else if (options.contain) query.set('fit', 'contain');
  const text = query.toString();
  return `/api/local-catalog/${id}/cover${text ? `?${text}` : ''}`;
}

export function parseLocalCover(src: unknown): CoverHints | null {
  if (typeof src !== 'string') return null;
  const match = LOCAL_COVER.exec(src);
  if (!match) return null;
  const query = new URLSearchParams(match[2] || '');
  const editions = Number(query.get('editions'));
  return {
    id: match[1].toLowerCase(),
    version: query.get('v'),
    editions: Number.isInteger(editions) && editions >= MIN_EDITIONS && editions <= MAX_EDITIONS ? editions : 0,
    contain: query.get('fit') === 'contain',
  };
}

export function editionCoverUrls(hints: CoverHints) {
  const version = hints.version ? `&v=${encodeURIComponent(hints.version)}` : '';
  return Array.from({ length: hints.editions }, (_, index) => `/api/local-catalog/${hints.id}/cover?edition=${index}${version}`);
}

export type PackSlice = {
  polygon: string;
  points: Array<[number, number]>;
  center: number;
  minWidth: number;
};
export type PackGeometry = { slices: PackSlice[]; separators: Array<{ top: number; bottom: number }> };

export function packGeometry(count: number): PackGeometry {
  const n = Math.max(MIN_EDITIONS, Math.min(MAX_EDITIONS, Math.trunc(count)));
  const lean = n === 2 ? 9 : n === 3 ? 7 : n === 4 ? 5.5 : 4.5;
  const round = (value: number) => Math.round(value * 100) / 100;
  const edge = (index: number) => {
    if (index === 0) return { top: 0, bottom: 0 };
    if (index === n) return { top: 100, bottom: 100 };
    const x = (index / n) * 100;
    return { top: round(x + lean), bottom: round(x - lean) };
  };
  const slices = Array.from({ length: n }, (_, index) => {
    const left = edge(index), right = edge(index + 1);
    const points: Array<[number, number]> = [[left.top, 0], [right.top, 0], [right.bottom, 100], [left.bottom, 100]];
    return {
      polygon: `polygon(${left.top}% 0, ${right.top}% 0, ${right.bottom}% 100%, ${left.bottom}% 100%)`,
      points,
      center: round((left.top + right.top + left.bottom + right.bottom) / 4),
      minWidth: round(Math.max(right.top, right.bottom) - Math.min(left.top, left.bottom)),
    };
  });
  return { slices, separators: Array.from({ length: n - 1 }, (_, index) => edge(index + 1)) };
}
