export interface RawHeader {
  width: number;
  height: number;
  offset: number;
}

export const RAW_HEADER_MAX = 24;

export function parseRawHeader(bytes: Uint8Array): RawHeader | null {
  const bar = bytes.indexOf(124);
  if (bar < 0) return null;
  const [w, h] = String.fromCharCode(...bytes.subarray(0, bar))
    .split(':')
    .map(Number);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) return null;
  return { width: w, height: h, offset: bar + 1 };
}

export function spriteKey(gameId: string, width: number): string {
  return `${gameId}@${Math.round(width * 10)}`;
}

export function nextToCapture<T>(items: readonly T[], idOf: (item: T) => string, settled: (item: T) => boolean, taken: (id: string) => boolean): T | null {
  return items.find((item) => settled(item) && !taken(idOf(item))) ?? null;
}
