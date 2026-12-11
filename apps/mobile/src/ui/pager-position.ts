export function pageAt(position: number, count: number): number {
  'worklet';
  if (count < 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(position)));
}

export function thumbOffset(position: number, count: number, segment: number): number {
  'worklet';
  if (count < 1) return 0;
  return Math.min(count - 1, Math.max(0, position)) * segment;
}
