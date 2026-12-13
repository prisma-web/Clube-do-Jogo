export function pageAt(position: number, count: number): number {
  'worklet';
  if (count < 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(position)));
}

export function thumbBox(position: number, widths: readonly number[]): { x: number; width: number } {
  'worklet';
  const count = widths.length;
  if (count < 1) return { x: 0, width: 0 };
  const at = Math.min(count - 1, Math.max(0, position));
  const from = Math.floor(at);
  const to = Math.min(count - 1, from + 1);
  const part = at - from;
  let x = 0;
  for (let i = 0; i < from; i++) x += widths[i];
  return { x: x + widths[from] * part, width: widths[from] + (widths[to] - widths[from]) * part };
}
