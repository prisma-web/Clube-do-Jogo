export const BACKDROP_GRAIN = {
  size: 160,
  frequency: 0.85,
  octaves: 2,
  alpha: 0.9,
  gray: 188,
  opacity: 0.3,
} as const;

const B = 0x100;
const N = 0x1000;
const RAND_M = 2147483647;
const RAND_A = 16807;
const RAND_Q = 127773;
const RAND_R = 2836;

function nextSeed(seed: number): number {
  const result = RAND_A * (seed % RAND_Q) - RAND_R * Math.trunc(seed / RAND_Q);
  return result <= 0 ? result + RAND_M : result;
}

function lattice(seed: number, channel: number) {
  let state = seed <= 0 ? -(seed % (RAND_M - 1)) + 1 : Math.min(seed, RAND_M - 1);
  const selector = new Int32Array(B + B + 2);
  const gradients: Float64Array[] = [];
  for (let k = 0; k < 4; k++) {
    const gradient = new Float64Array((B + B + 2) * 2);
    for (let i = 0; i < B; i++) {
      selector[i] = i;
      for (let j = 0; j < 2; j++) {
        state = nextSeed(state);
        gradient[i * 2 + j] = ((state % (B + B)) - B) / B;
      }
      const length = Math.hypot(gradient[i * 2], gradient[i * 2 + 1]);
      gradient[i * 2] /= length;
      gradient[i * 2 + 1] /= length;
    }
    gradients.push(gradient);
  }
  for (let i = B - 1; i > 0; i--) {
    const kept = selector[i];
    state = nextSeed(state);
    const j = state % B;
    selector[i] = selector[j];
    selector[j] = kept;
  }
  for (let i = 0; i < B + 2; i++) {
    selector[B + i] = selector[i];
    for (const gradient of gradients) {
      gradient[(B + i) * 2] = gradient[i * 2];
      gradient[(B + i) * 2 + 1] = gradient[i * 2 + 1];
    }
  }
  return { selector, gradient: gradients[channel] };
}

interface Stitch {
  width: number;
  height: number;
  wrapX: number;
  wrapY: number;
}

const sCurve = (t: number) => t * t * (3 - 2 * t);
const lerp = (t: number, a: number, b: number) => a + t * (b - a);

function noise2({ selector, gradient }: ReturnType<typeof lattice>, x: number, y: number, stitch: Stitch): number {
  const tx = x + N;
  const ty = y + N;
  let bx0 = Math.trunc(tx) & 0xff;
  let bx1 = (bx0 + 1) & 0xff;
  let by0 = Math.trunc(ty) & 0xff;
  let by1 = (by0 + 1) & 0xff;
  const rx0 = tx - Math.trunc(tx);
  const ry0 = ty - Math.trunc(ty);
  const rx1 = rx0 - 1;
  const ry1 = ry0 - 1;
  if (bx0 >= stitch.wrapX) bx0 -= stitch.width;
  if (bx1 >= stitch.wrapX) bx1 -= stitch.width;
  if (by0 >= stitch.wrapY) by0 -= stitch.height;
  if (by1 >= stitch.wrapY) by1 -= stitch.height;
  bx0 &= 0xff;
  bx1 &= 0xff;
  by0 &= 0xff;
  by1 &= 0xff;
  const i = selector[bx0];
  const j = selector[bx1];
  const b00 = selector[i + by0] * 2;
  const b10 = selector[j + by0] * 2;
  const b01 = selector[i + by1] * 2;
  const b11 = selector[j + by1] * 2;
  const sx = sCurve(rx0);
  const sy = sCurve(ry0);
  const a = lerp(sx, rx0 * gradient[b00] + ry0 * gradient[b00 + 1], rx1 * gradient[b10] + ry0 * gradient[b10 + 1]);
  const b = lerp(sx, rx0 * gradient[b01] + ry1 * gradient[b01 + 1], rx1 * gradient[b11] + ry1 * gradient[b11 + 1]);
  return lerp(sy, a, b);
}

function stitchedFrequency(frequency: number, tile: number): number {
  const low = Math.floor(tile * frequency) / tile;
  const high = Math.ceil(tile * frequency) / tile;
  return low > 0 && frequency / low < high / frequency ? low : high;
}

export function fractalNoise(size: number, frequency: number, octaves: number, channel = 3, seed = 0): Float64Array {
  const noise = lattice(seed, channel);
  const base = stitchedFrequency(frequency, size);
  const out = new Float64Array(size * size);
  const stitch: Stitch = { width: 0, height: 0, wrapX: 0, wrapY: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      stitch.width = stitch.height = Math.round(size * base);
      stitch.wrapX = stitch.wrapY = N + stitch.width;
      let sum = 0;
      let vx = x * base;
      let vy = y * base;
      let ratio = 1;
      for (let octave = 0; octave < octaves; octave++) {
        sum += noise2(noise, vx, vy, stitch) / ratio;
        vx *= 2;
        vy *= 2;
        ratio *= 2;
        stitch.width *= 2;
        stitch.wrapX = 2 * stitch.wrapX - N;
        stitch.height *= 2;
        stitch.wrapY = 2 * stitch.wrapY - N;
      }
      out[x + y * size] = Math.min(1, Math.max(0, (sum + 1) / 2));
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function chunk(type: string, data: Uint8Array): number[] {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

function stored(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 0xffff));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let at = 2;
  for (let block = 0; block < blocks; block++) {
    const start = block * 0xffff;
    const length = Math.min(0xffff, raw.length - start);
    out[at++] = block === blocks - 1 ? 1 : 0;
    out[at++] = length & 255;
    out[at++] = length >>> 8;
    out[at++] = ~length & 255;
    out[at++] = (~length >>> 8) & 255;
    out.set(raw.subarray(start, start + length), at);
    at += length;
  }
  out.set(u32(adler32(raw)), at);
  return out;
}

export function grayAlphaPng(width: number, height: number, gray: number, alpha: ArrayLike<number>): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 2));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 2);
    for (let x = 0; x < width; x++) {
      raw[row + 1 + x * 2] = gray;
      raw[row + 2 + x * 2] = alpha[x + y * width];
    }
  }
  const header = new Uint8Array([...u32(width), ...u32(height), 8, 4, 0, 0, 0]);
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', header), ...chunk('IDAT', stored(raw)), ...chunk('IEND', new Uint8Array())]);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += BASE64[a >> 2] + BASE64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? BASE64[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < bytes.length ? BASE64[c & 63] : '=';
  }
  return out;
}

let grain: string | null = null;

export function backdropGrainUri(): string {
  if (grain) return grain;
  const { size, frequency, octaves, alpha, gray } = BACKDROP_GRAIN;
  const noise = fractalNoise(size, frequency, octaves);
  const alphas = Array.from(noise, (value) => Math.round(255 * alpha * value));
  grain = `data:image/png;base64,${toBase64(grayAlphaPng(size, size, gray, alphas))}`;
  return grain;
}
