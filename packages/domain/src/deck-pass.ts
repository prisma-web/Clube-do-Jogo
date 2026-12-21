import { DECK_PASS_TAKES } from './deck-pass-takes';

export const DECK_PASS_RATE = 22050;
export const DECK_PASS_TAKE_COUNT = DECK_PASS_TAKES.length;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytes(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let count = 0;
  let at = 0;
  for (const letter of clean) {
    bits = (bits << 6) | LETTERS.indexOf(letter);
    count += 6;
    if (count >= 8) {
      count -= 8;
      out[at++] = (bits >> count) & 0xff;
      bits &= (1 << count) - 1;
    }
  }
  return out;
}

export function deckPassTake(take: number): Float32Array {
  const raw = bytes(DECK_PASS_TAKES[((take % DECK_PASS_TAKE_COUNT) + DECK_PASS_TAKE_COUNT) % DECK_PASS_TAKE_COUNT]);
  const view = new DataView(raw.buffer);
  return Float32Array.from({ length: raw.length / 2 }, (_, i) => view.getInt16(i * 2, true) / 32768);
}

export function nextDeckPassTake(last: number): number {
  return (last + 1) % DECK_PASS_TAKE_COUNT;
}
