export type MediaImageType = 'image/webp' | 'image/jpeg' | 'image/png';
export const MEDIA_IMAGE_TYPES: readonly MediaImageType[] = ['image/webp', 'image/jpeg', 'image/png'];
export const MEDIA_IMAGE_EXTENSION: Record<MediaImageType, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export const mediaImageLabels = {
  empty: 'Envie uma imagem.',
  wrongType: 'Use uma imagem PNG, JPEG ou WebP.',
  unreadable: 'Não foi possível ler essa imagem. Escolha outra.',
  tooBigAfterEncoding: 'A imagem ficou grande demais. Escolha outra imagem.',
  keptMetadata: 'Não foi possível tirar a localização e os dados da câmera desta imagem. Escolha outra imagem.',
  uploadFailed: 'Não foi possível enviar a foto agora.',
} as const;

export function imageBytesProblem(rule: Pick<MediaImageRule, 'maxBytes'>): string {
  return `A imagem passou de ${Math.round(rule.maxBytes / 1000)} KB. Escolha outra imagem.`;
}

export function imageSideProblem(rule: Pick<MediaImageRule, 'maxSide'>): string {
  return `A imagem passou de ${rule.maxSide} px. Escolha outra imagem.`;
}

export function mediaImageType(value: string | null | undefined): MediaImageType | null {
  const type = value?.trim().toLowerCase() === 'image/jpg' ? 'image/jpeg' : value?.trim().toLowerCase();
  return (MEDIA_IMAGE_TYPES as readonly (string | undefined)[]).includes(type) ? (type as MediaImageType) : null;
}

export interface MediaImageRule {
  maxBytes: number;
  maxSide: number;
  encodings: ReadonlyArray<[side: number, quality: number]>;
}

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

export function probeImage(bytes: Uint8Array): ProbedImage | null {
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(bytes, 1, 'PNG\r\n\x1a\n') && ascii(bytes, 12, 'IHDR'))
    return sized('image/png', u32be(bytes, 16), u32be(bytes, 20));
  if (bytes.length >= 30 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    if (ascii(bytes, 12, 'VP8 ') && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a)
      return sized('image/webp', u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff);
    if (ascii(bytes, 12, 'VP8L') && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return sized('image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (ascii(bytes, 12, 'VP8X')) return sized('image/webp', u24le(bytes, 24) + 1, u24le(bytes, 27) + 1);
    return null;
  }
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
      if (startOfFrame) return sized('image/jpeg', u16be(bytes, offset + 7), u16be(bytes, offset + 5));
      if (length < 2) return null;
      offset += 2 + length;
    }
  }
  return null;
}

function sized(type: MediaImageType, width: number, height: number): ProbedImage | null {
  return width > 0 && height > 0 ? { type, width, height } : null;
}

export function checkMediaImage(bytes: Uint8Array, rule: MediaImageRule): { problem: string } | { image: ProbedImage } {
  if (!bytes.byteLength) return { problem: mediaImageLabels.empty };
  if (bytes.byteLength > rule.maxBytes) return { problem: imageBytesProblem(rule) };
  const image = probeImage(bytes);
  if (!image) return { problem: mediaImageLabels.wrongType };
  if (Math.max(image.width, image.height) > rule.maxSide) return { problem: imageSideProblem(rule) };
  return { image };
}
