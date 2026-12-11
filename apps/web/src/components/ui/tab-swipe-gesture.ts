export interface TabScrollInput {
  from: number;
  barTop: number;
  barBottom: number;
  headerBottom: number;
  kept: number | undefined;
  swiped: boolean;
}

export function tabScrollTarget({ from, barTop, barBottom, headerBottom, kept, swiped }: TabScrollInput): number {
  const start = Math.max(0, barTop - headerBottom);
  const barHidden = from >= barBottom - headerBottom;
  if (!barHidden && !(swiped && from >= start - 1)) return from;
  return Math.max(start, kept ?? start);
}

export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
