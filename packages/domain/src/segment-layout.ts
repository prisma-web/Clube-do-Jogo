export const SEGMENT_PADDING = 8;
export const SEGMENT_MIN_PADDING = 4;

export type SegmentFit = 'equal' | 'content' | 'compact' | 'shrink';

export function segmentLayout(natural: readonly number[], room: number, canCompact: boolean): { widths: number[]; fit: SegmentFit } {
  const count = natural.length;
  if (!count) return { widths: [], fit: 'equal' };
  const equal = Array.from({ length: count }, () => room / count);
  if (Math.max(...natural) + SEGMENT_PADDING * 2 <= room / count) return { widths: equal, fit: 'equal' };
  const sum = natural.reduce((total, width) => total + width, 0);
  if (sum + SEGMENT_MIN_PADDING * 2 * count <= room) return { widths: natural.map((width) => width + (room - sum) / count), fit: 'content' };
  if (canCompact) return { widths: equal, fit: 'compact' };
  return { widths: natural.map((width) => (room * width) / sum), fit: 'shrink' };
}
