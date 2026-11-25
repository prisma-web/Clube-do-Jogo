/**
 * Uploaded pictures (avatars, club pictures): accepted formats, limits and the server-side check.
 * The type comes from the bytes (magic numbers), never from the client's Content-Type, and the
 * dimensions from the image header, so an oversized or disguised file is refused without decoding it.
 * Shared by the upload route, the editors (their client-side compression targets) and scripts.
 */

export type MediaImageType = "image/webp" | "image/jpeg" | "image/png";
export const MEDIA_IMAGE_TYPES: readonly MediaImageType[] = ["image/webp", "image/jpeg", "image/png"];
export const MEDIA_IMAGE_EXTENSION: Record<MediaImageType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export interface MediaImageRule {
  /** Largest stored file, in bytes. */
  maxBytes: number;
  /** Longest side, in pixels. */
  maxSide: number;
  /** Client-side WebP encodings to try, largest first: [longest side, quality]. */
  encodings: ReadonlyArray<[side: number, quality: number]>;
}

/** Avatars: shown at most ~160 px (×3 on a phone screen); 512 px WebP is ~30–60 KB. */
export const AVATAR_IMAGE: MediaImageRule = {
  maxBytes: 200_000,
  maxSide: 512,
  encodings: [
    [512, 0.85],
    [512, 0.72],
    [384, 0.7],
    [256, 0.65],
  ],
};

/**
 * Club pictures: the same rules as the stored data URL (club-picture-settings.tsx, 580 000 characters
 * of base64 ≈ 435 KB) and its 1280 px banner.
 */
export const CLUB_PICTURE_IMAGE: MediaImageRule = {
  maxBytes: 435_000,
  maxSide: 1280,
  encodings: [
    [1280, 0.8],
    [1280, 0.7],
    [1024, 0.7],
    [800, 0.65],
    [640, 0.6],
  ],
};

export interface ProbedImage {
  type: MediaImageType;
  width: number;
  height: number;
}

const ascii = (bytes: Uint8Array, start: number, text: string) =>
  [...text].every((char, index) => bytes[start + index] === char.charCodeAt(0));
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

/** Format and size from the file header, or null when it is not a PNG, JPEG or WebP image. */
export function probeImage(bytes: Uint8Array): ProbedImage | null {
  // PNG: signature, then the IHDR chunk with width and height.
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(bytes, 1, "PNG\r\n\x1a\n") && ascii(bytes, 12, "IHDR"))
    return sized("image/png", u32be(bytes, 16), u32be(bytes, 20));
  // WebP: RIFF....WEBP and one of the three frame headers.
  if (bytes.length >= 30 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) {
    if (ascii(bytes, 12, "VP8 ") && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a)
      return sized("image/webp", u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff);
    if (ascii(bytes, 12, "VP8L") && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return sized("image/webp", (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (ascii(bytes, 12, "VP8X")) return sized("image/webp", u24le(bytes, 24) + 1, u24le(bytes, 27) + 1);
    return null;
  }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      const length = u16be(bytes, offset + 2);
      const startOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (startOfFrame) return sized("image/jpeg", u16be(bytes, offset + 7), u16be(bytes, offset + 5));
      if (length < 2) return null;
      offset += 2 + length;
    }
  }
  return null;
}

function sized(type: MediaImageType, width: number, height: number): ProbedImage | null {
  return width > 0 && height > 0 ? { type, width, height } : null;
}

/** Why this file is refused (a message for the person), or the probed image. */
export function checkMediaImage(bytes: Uint8Array, rule: MediaImageRule): { problem: string } | { image: ProbedImage } {
  if (!bytes.byteLength) return { problem: "Envie uma imagem." };
  if (bytes.byteLength > rule.maxBytes)
    return { problem: `A imagem passou de ${Math.round(rule.maxBytes / 1000)} KB. Escolha outra imagem.` };
  const image = probeImage(bytes);
  if (!image) return { problem: "Use uma imagem PNG, JPEG ou WebP." };
  if (Math.max(image.width, image.height) > rule.maxSide)
    return { problem: `A imagem passou de ${rule.maxSide} px. Escolha outra imagem.` };
  return { image };
}
