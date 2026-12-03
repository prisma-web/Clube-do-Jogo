export type ImageSize = { width: number; height: number };

export const NOTE_THUMB_HEIGHT = 200;
export const NOTE_THUMB_MIN_ASPECT = 0.6;
export const NOTE_THUMB_MAX_ASPECT = 1.8;
export const NOTE_THUMB_FALLBACK_ASPECT = 4 / 3;

const HEADER_BYTES = 65_536;
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_INDEX = new Map([...BASE64].map((char, index) => [char, index]));

function decodePrefix(base64: string, maxBytes: number): Uint8Array {
  const chars = base64.slice(0, Math.ceil(maxBytes / 3) * 4).replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((chars.length * 3) / 4));
  let length = 0;
  for (let index = 0; index + 1 < chars.length; index += 4) {
    const a = BASE64_INDEX.get(chars[index]) ?? 0;
    const b = BASE64_INDEX.get(chars[index + 1]) ?? 0;
    const c = BASE64_INDEX.get(chars[index + 2]);
    const d = BASE64_INDEX.get(chars[index + 3]);
    out[length++] = (a << 2) | (b >> 4);
    if (c !== undefined) out[length++] = ((b & 15) << 4) | (c >> 2);
    if (c !== undefined && d !== undefined) out[length++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, length);
}

function pngSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
  const read = (at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  return { width: read(16), height: read(20) };
}

function gifSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 10 || bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) return null;
  return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
}

function jpegSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (frame) return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    at += 2 + length;
  }
  return null;
}

function webpSize(bytes: Uint8Array): ImageSize | null {
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 30 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null;
  const chunk = tag(12);
  if (chunk === 'VP8 ') return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    return {
      width: (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1,
      height: (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1,
    };
  }
  return null;
}

export function imageSizeFromDataUrl(dataUrl: string | null | undefined): ImageSize | null {
  if (!dataUrl) return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !dataUrl.slice(0, comma).includes(';base64')) return null;
  const bytes = decodePrefix(dataUrl.slice(comma + 1), HEADER_BYTES);
  const size = pngSize(bytes) ?? gifSize(bytes) ?? webpSize(bytes) ?? jpegSize(bytes);
  return size && size.width > 0 && size.height > 0 ? size : null;
}

export function noteThumbAspect(size: ImageSize | null): number {
  if (!size || size.width <= 0 || size.height <= 0) return NOTE_THUMB_FALLBACK_ASPECT;
  return Math.min(NOTE_THUMB_MAX_ASPECT, Math.max(NOTE_THUMB_MIN_ASPECT, size.width / size.height));
}

export function noteThumbSize(size: ImageSize | null, maxWidth: number): ImageSize {
  const aspect = noteThumbAspect(size);
  const width = Math.min(Math.max(0, maxWidth), NOTE_THUMB_HEIGHT * aspect);
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

export function noteImageGallery<T extends { id: string; imageDataUrl?: string }>(notes: readonly T[]) {
  const entries = notes.flatMap(note => (note.imageDataUrl ? [{ id: note.id, url: note.imageDataUrl }] : []));
  return {
    urls: entries.map(entry => entry.url),
    indexOf: (noteId: string) => entries.findIndex(entry => entry.id === noteId),
  };
}

export function isNearEnd(offsetY: number, viewportHeight: number, contentHeight: number, slack = 32): boolean {
  'worklet';
  return offsetY + viewportHeight >= contentHeight - slack;
}
