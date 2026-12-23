import { isCatalogScreenshot } from './catalog-cover';
import { coverPanRoom, coverSize, focusAfterZoom, type FrameSize } from './cover-framing';
import type { AvatarCrop } from './types';

export const AVATAR_ZOOM_MIN = 1;
export const AVATAR_ZOOM_MAX = 2.5;
export const AVATAR_ZOOM_STEP = 0.05;

export const DEFAULT_AVATAR_CROP: AvatarCrop = { x: 50, y: 50, zoom: AVATAR_ZOOM_MIN };
export const DEFAULT_AVATAR_SELECTION_CROP: AvatarCrop = { ...DEFAULT_AVATAR_CROP, zoom: 1.1 };

export function zoomValueLabel(zoom: number): string {
  return `${zoom.toFixed(2)}x`;
}

export function imageAvatarUrl(url: string, secureOrigin: string | null): string | null {
  let absolute = url.trim();
  if (absolute.startsWith('/') && !absolute.startsWith('//')) {
    if (!secureOrigin?.startsWith('https://')) return null;
    absolute = `${secureOrigin.replace(/\/$/, '')}${absolute}`;
  }
  return /^(https:)?\/\/\S+$/.test(absolute) && absolute.length <= 2048 ? absolute : null;
}

const avatarAddress = (url: string | null | undefined) => url?.trim().replace(/^https:\/\//i, '//') || null;

export function sameAvatarUrl(saved: string | null | undefined, candidate: string | null | undefined): boolean {
  const address = avatarAddress(saved);
  return !!address && address === avatarAddress(candidate);
}

function finiteOr(value: number | undefined, fallback: number) {
  'worklet';
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number | undefined, minimum: number, maximum: number, fallback: number) {
  'worklet';
  return Math.max(minimum, Math.min(maximum, finiteOr(value, fallback)));
}

export function normalizeAvatarCrop(crop?: Partial<AvatarCrop> | null): AvatarCrop {
  'worklet';
  return {
    x: clamp(crop?.x, 0, 100, DEFAULT_AVATAR_CROP.x),
    y: clamp(crop?.y, 0, 100, DEFAULT_AVATAR_CROP.y),
    zoom: clamp(crop?.zoom, AVATAR_ZOOM_MIN, AVATAR_ZOOM_MAX, DEFAULT_AVATAR_CROP.zoom),
  };
}

export function sameAvatarCrop(a: Partial<AvatarCrop> | null | undefined, b: Partial<AvatarCrop> | null | undefined): boolean {
  const left = normalizeAvatarCrop(a);
  const right = normalizeAvatarCrop(b);
  return left.x === right.x && left.y === right.y && left.zoom === right.zoom;
}

export function avatarNativeTransform(crop: Partial<AvatarCrop> | null | undefined, size: number) {
  const next = normalizeAvatarCrop(crop);
  const shift = (percent: number) => (1 - next.zoom) * (percent / 100 - 0.5) * size;
  return [
    { translateX: shift(next.x) },
    { translateY: shift(next.y) },
    { scale: next.zoom },
  ];
}

export function avatarImageStyle(crop?: Partial<AvatarCrop> | null) {
  const next = normalizeAvatarCrop(crop);
  return {
    objectPosition: `${next.x}% ${next.y}%`,
    transform: `scale(${next.zoom})`,
    transformOrigin: `${next.x}% ${next.y}%`,
  };
}

export function avatarImageWidth(url: string | null | undefined, cssSize: number, crop: Partial<AvatarCrop> | null | undefined): number {
  const wide = url && isCatalogScreenshot(url) ? 16 / 9 : 1;
  return Math.ceil(cssSize * normalizeAvatarCrop(crop).zoom * wide);
}

export type AvatarImageSize = { width: number; height: number };
type Offset = { x: number; y: number };

function frameSize(frame: number | FrameSize): FrameSize {
  'worklet';
  return typeof frame === 'number' ? { width: frame, height: frame } : frame;
}

function overflow(frame: number | FrameSize, image: AvatarImageSize | null | undefined, zoom: number): Offset {
  'worklet';
  return coverPanRoom(frameSize(frame), image, zoom);
}

export function croppedImageArea(crop: Partial<AvatarCrop> | null | undefined, frame: FrameSize, image: AvatarImageSize) {
  const next = normalizeAvatarCrop(crop);
  const scale = Math.max(frame.width / image.width, frame.height / image.height) * next.zoom;
  const width = frame.width / scale;
  const height = frame.height / scale;
  return { x: ((image.width - width) * next.x) / 100, y: ((image.height - height) * next.y) / 100, width, height };
}

export function croppedImageFraction(crop: Partial<AvatarCrop> | null | undefined, frame: FrameSize, image: AvatarImageSize) {
  const area = croppedImageArea(crop, frame, image);
  return { x: area.x / image.width, y: area.y / image.height, width: area.width / image.width, height: area.height / image.height };
}

function round(value: number) {
  'worklet';
  return Math.round(value * 1e6) / 1e6 + 0;
}

export function avatarPreviewOffset(frame: number | FrameSize, image: AvatarImageSize | null | undefined, crop: Partial<AvatarCrop> | null | undefined): Offset {
  const next = normalizeAvatarCrop(crop);
  const room = overflow(frame, image, next.zoom);
  return { x: round((room.x * (50 - next.x)) / 100), y: round((room.y * (50 - next.y)) / 100) };
}

export function avatarCropAfterPan(start: Partial<AvatarCrop>, translation: Offset, frame: number | FrameSize, image: AvatarImageSize | null | undefined): AvatarCrop {
  'worklet';
  const next = normalizeAvatarCrop(start);
  const room = overflow(frame, image, next.zoom);
  const move = (value: number, delta: number, space: number) => (space > 1e-6 ? value - (delta / space) * 100 : value);
  return normalizeAvatarCrop({ ...next, x: move(next.x, translation.x, room.x), y: move(next.y, translation.y, room.y) });
}

export function avatarCropAfterZoom(
  start: Partial<AvatarCrop>,
  zoom: number,
  at: Offset,
  frame: number | FrameSize,
  image: AvatarImageSize | null | undefined,
): AvatarCrop {
  'worklet';
  const next = normalizeAvatarCrop(start);
  const target = normalizeAvatarCrop({ ...next, zoom }).zoom;
  const focus = focusAfterZoom({ x: next.x / 100, y: next.y / 100 }, next.zoom, target, at, frameSize(frame), image);
  return normalizeAvatarCrop({ x: round(focus.x * 100), y: round(focus.y * 100), zoom: target });
}

export function avatarCropPlacement(crop: Partial<AvatarCrop> | null | undefined, frame: number | FrameSize, image: AvatarImageSize | null | undefined) {
  'worklet';
  const next = normalizeAvatarCrop(crop);
  const box = frameSize(frame);
  const cover = coverSize(box, image);
  const along = (length: number, coverLength: number, percent: number) => {
    const origin = (length * percent) / 100;
    const start = ((length - coverLength) * percent) / 100;
    return origin + next.zoom * (start - origin) - (coverLength * (1 - next.zoom)) / 2;
  };
  return {
    width: cover.width,
    height: cover.height,
    translateX: round(along(box.width, cover.width, next.x)),
    translateY: round(along(box.height, cover.height, next.y)),
    scale: next.zoom,
  };
}

export function cropFrameSize(available: number, aspect: number, maxWidth?: number): FrameSize {
  const cap = maxWidth !== undefined && Number.isFinite(maxWidth) ? maxWidth : Infinity;
  const room = Number.isFinite(available) ? available : Number.isFinite(cap) ? cap : 1;
  const width = Math.max(1, Math.min(room, cap));
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return { width, height: round(width / ratio) };
}

export function avatarContentPosition(crop: Partial<AvatarCrop> | null | undefined) {
  const next = normalizeAvatarCrop(crop);
  return { left: `${next.x}%`, top: `${next.y}%` } as const;
}

export function largestImageUrl(url: string): string {
  return url
    .replace(/^(https:\/\/images\.igdb\.com\/igdb\/image\/upload\/)t_[a-z0-9_]+\//, '$1t_1080p/')
    .replace(/^(https:\/\/lh3\.googleusercontent\.com\/.+)=s\d+(-c)?$/, '$1=s1024')
    .replace(/^(https:\/\/cdn\.discordapp\.com\/[^?]+\?(?:.*&)?size=)\d+/, (_, start: string) => `${start}1024`);
}

export function initials(name?: string | null) {
  return (name || 'Membro')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}
