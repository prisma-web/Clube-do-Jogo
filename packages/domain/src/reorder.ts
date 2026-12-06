export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.min(Math.max(0, to), next.length), 0, item);
  return next;
}

export function slotAt(centres: readonly number[], at: number): number {
  return centres.reduce((count, centre) => (centre < at ? count + 1 : count), 0);
}
