import { coverTone, type CoverTone } from './cover-tone';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';

function decode83(text: string): number {
  let value = 0;
  for (const char of text) {
    const digit = DIGITS.indexOf(char);
    if (digit < 0) return NaN;
    value = value * 83 + digit;
  }
  return value;
}

function toLinear(value: number): number {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function toSrgb(value: number): number {
  const v = Math.min(1, Math.max(0, value));
  return v <= 0.0031308 ? Math.round(v * 12.92 * 255) : Math.round((1.055 * v ** (1 / 2.4) - 0.055) * 255);
}

const signedSquare = (value: number) => Math.sign(value) * value * value;

export function decodeBlurhash(hash: string, width: number, height: number): Uint8ClampedArray | null {
  if (hash.length < 6) return null;
  const size = decode83(hash[0]);
  const columns = (size % 9) + 1;
  const rows = Math.floor(size / 9) + 1;
  if (!Number.isFinite(size) || hash.length !== 4 + 2 * columns * rows) return null;
  const maximum = (decode83(hash[1]) + 1) / 166;
  const dc = decode83(hash.slice(2, 6));
  if (!Number.isFinite(maximum) || !Number.isFinite(dc)) return null;
  const colors: number[][] = [[toLinear(dc >> 16), toLinear((dc >> 8) & 255), toLinear(dc & 255)]];
  for (let index = 1; index < columns * rows; index++) {
    const value = decode83(hash.slice(4 + index * 2, 6 + index * 2));
    if (!Number.isFinite(value)) return null;
    colors.push([Math.floor(value / 361), Math.floor(value / 19) % 19, value % 19].map((q) => signedSquare((q - 9) / 9) * maximum));
  }
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < columns; i++) {
          const basis = Math.cos((Math.PI * x * i) / width) * Math.cos((Math.PI * y * j) / height);
          const color = colors[i + j * columns];
          r += color[0] * basis;
          g += color[1] * basis;
          b += color[2] * basis;
        }
      }
      const at = 4 * (x + y * width);
      pixels[at] = toSrgb(r);
      pixels[at + 1] = toSrgb(g);
      pixels[at + 2] = toSrgb(b);
      pixels[at + 3] = 255;
    }
  }
  return pixels;
}

export const COVER_SAMPLE_SIZE = { width: 24, height: 32 } as const;

export function blurhashTone(hash: string | null | undefined): CoverTone | null {
  const pixels = hash ? decodeBlurhash(hash, COVER_SAMPLE_SIZE.width, COVER_SAMPLE_SIZE.height) : null;
  return pixels ? coverTone(pixels) : null;
}
