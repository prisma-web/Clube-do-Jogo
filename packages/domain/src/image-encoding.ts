import { mediaImageType, type MediaImageRule, type MediaImageType } from './media-image';

export type ImageEncodings = ReadonlyArray<readonly [side: number, quality: number]>;
export type ImageSize = { width: number; height: number };

export const NOTE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const NOTE_IMAGE_MAX_SOURCE_BYTES = 25_000_000;
export const NOTE_IMAGE_MAX_GIF_BYTES = 1_000_000;
export const NOTE_IMAGE_ENCODINGS: ImageEncodings = [
  [1600, 0.82],
  [1600, 0.7],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];

export const noteImageLabels = {
  wrongType: 'Use uma imagem PNG, JPEG, WebP ou GIF.',
  gifTooLarge: 'Escolha um GIF de até 1 MB.',
  sourceTooLarge: 'Escolha uma imagem de até 25 MB.',
  tooLarge: 'Esta imagem ficou grande demais. Escolha outra.',
  unreadable: 'Não foi possível ler a imagem. Escolha outra.',
} as const;

export const REENCODED_SOURCE_TYPES = ['image/heic', 'image/heif'] as const;

export function noteImageType(value: string | null | undefined): (typeof NOTE_IMAGE_TYPES)[number] | null {
  return value?.trim().toLowerCase() === 'image/gif' ? 'image/gif' : mediaImageType(value);
}

export function reencodedSourceType(value: string | null | undefined): MediaImageType | (typeof REENCODED_SOURCE_TYPES)[number] | null {
  const type = value?.trim().toLowerCase();
  return mediaImageType(type) ?? REENCODED_SOURCE_TYPES.find((accepted) => accepted === type) ?? null;
}

export function noteImageProblem(file: { type: string | null | undefined; size: number | null | undefined }, options: { reencoded?: boolean } = {}): string | null {
  const type = noteImageType(file.type) ?? (options.reencoded ? reencodedSourceType(file.type) : null);
  if (!type) return noteImageLabels.wrongType;
  if (type === 'image/gif' && (file.size ?? 0) > NOTE_IMAGE_MAX_GIF_BYTES) return noteImageLabels.gifTooLarge;
  if ((file.size ?? 0) > NOTE_IMAGE_MAX_SOURCE_BYTES) return noteImageLabels.sourceTooLarge;
  return null;
}

export function mediaImageDataUrlLength(rule: Pick<MediaImageRule, 'maxBytes'>): number {
  return Math.floor(rule.maxBytes / 3) * 4;
}

export function scaledImageSize(size: ImageSize, side: number): ImageSize {
  const scale = Math.min(1, side / Math.max(size.width, size.height));
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

export async function smallestEncoding(
  encodings: ImageEncodings,
  maxLength: number,
  encode: (side: number, quality: number) => Promise<string | null>,
): Promise<string | null> {
  let smallest: string | null = null;
  for (const [side, quality] of encodings) {
    const encoded = await encode(side, quality);
    if (!encoded) break;
    if (!smallest || encoded.length < smallest.length) smallest = encoded;
    if (smallest.length <= maxLength) break;
  }
  return smallest;
}

const ascii = (bytes: Uint8Array, start: number, text: string) =>
  start + text.length <= bytes.length && [...text].every((char, index) => bytes[start + index] === char.charCodeAt(0));

function jpegMetadata(bytes: Uint8Array): boolean {
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) return false;
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe1 && (ascii(bytes, offset + 4, 'Exif\0') || ascii(bytes, offset + 4, 'http://ns.adobe.com/xap/'))) return true;
    if (length < 2) return false;
    offset += 2 + length;
  }
  return false;
}

function pngMetadata(bytes: Uint8Array): boolean {
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = ((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3];
    if (ascii(bytes, offset + 4, 'eXIf')) return true;
    if (ascii(bytes, offset + 4, 'iTXt') && ascii(bytes, offset + 8, 'XML:com.adobe.xmp')) return true;
    if (ascii(bytes, offset + 4, 'IEND')) return false;
    offset += 12 + length;
  }
  return false;
}

function webpMetadata(bytes: Uint8Array): boolean {
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    if (ascii(bytes, offset, 'EXIF') || ascii(bytes, offset, 'XMP ')) return true;
    const length = bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | ((bytes[offset + 7] << 24) >>> 0);
    offset += 8 + length + (length % 2);
  }
  return false;
}

export function imageHasMetadata(bytes: Uint8Array): boolean {
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return jpegMetadata(bytes);
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 'PNG')) return pngMetadata(bytes);
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) return webpMetadata(bytes);
  return false;
}
