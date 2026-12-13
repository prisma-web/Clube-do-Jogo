export const ROLL_MS = 320;

export type RollDirection = 'up' | 'down';

export interface RollSlot {
  key: number;
  char: string;
  strip: readonly string[];
}

const isDigit = (char: string) => char >= '0' && char <= '9' && char.length === 1;

export function digitStrip(from: string, to: string, direction: RollDirection): readonly string[] {
  if (from === to) return [to];
  if (!isDigit(from) || !isDigit(to)) return [from, to];
  const step = direction === 'up' ? 1 : 9;
  const strip = [from];
  for (let digit = Number(from); String(digit) !== to; ) {
    digit = (digit + step) % 10;
    strip.push(String(digit));
  }
  return strip;
}

export function rollSlots(previous: string, next: string, direction: RollDirection): RollSlot[] {
  const before = [...previous].reverse();
  return [...next]
    .reverse()
    .map((char, key) => {
      const from = before[key] ?? '';
      return { key, char, strip: isDigit(char) ? digitStrip(isDigit(from) ? from : '', char, direction) : [char] };
    })
    .reverse();
}

export interface RollState {
  id: string | number | undefined;
  value: number;
  from: number | null;
  run: number;
}

const onScreen = new Map<string | number, number>();

export function rememberRoll(id: string | number | undefined, value: number): (() => void) | undefined {
  if (id === undefined) return undefined;
  onScreen.set(id, value);
  return () => void onScreen.delete(id);
}

export function initialRoll(id: string | number | undefined, value: number, run = 0): RollState {
  const before = id === undefined ? undefined : onScreen.get(id);
  return { id, value, from: before === undefined || before === value ? null : before, run };
}

export function rollState(current: RollState, id: string | number | undefined, value: number): RollState {
  if (current.id !== id) return initialRoll(id, value, current.run + 1);
  if (current.value === value) return current;
  return { id, value, from: current.value, run: current.run + 1 };
}

export const rollDirection = (from: number, to: number): RollDirection => (to < from ? 'down' : 'up');
