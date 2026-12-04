import {
  COVER_CURVE,
  backdropPanelFrame,
  backdropScale,
  coverSize,
  type BackdropBand,
  type BackdropFrame,
  type BackdropFraming,
  type FramePoint,
  type FrameSize,
} from '@clube-do-jogo/domain';

export const PORTRAIT_SIZE = 96;
export const PORTRAIT_BELOW = Math.round(PORTRAIT_SIZE * COVER_CURVE.below);
export const VITRINE_HEIGHT = 224 + PORTRAIT_BELOW;
export const VITRINE_CUT = 56;
export const VITRINE_COVER_SIZE = { width: 264, height: 374 } as const;

const HAND_OVERLAP = 16;
const HAND_MARGIN = 16;

export type Size = FrameSize;

export interface VitrineEdge {
  x: number;
  topOffset: number;
  angle: number;
}

export interface EdgeClipGeometry {
  width: number;
  height: number;
  outer: FramePoint;
  inner: FramePoint;
}

export interface VitrinePanelGeometry {
  boxLeft: number;
  boxWidth: number;
  slot: number;
  left: VitrineEdge | null;
  right: VitrineEdge | null;
}

export interface CoverTransform {
  width: number;
  height: number;
  translateX: number;
  translateY: number;
  scale: number;
}

function edge(x: number, lean: number, cut: number, height: number): VitrineEdge {
  const topOffset = lean * cut;
  return { x, topOffset, angle: Math.atan((2 * topOffset) / height) };
}

export function vitrineBand(leans: readonly number[], width: number): BackdropBand {
  return { width, height: VITRINE_HEIGHT, cut: VITRINE_CUT, leans };
}

export function vitrinePanels(band: BackdropBand): VitrinePanelGeometry[] {
  const count = band.leans.length + 1;
  const panelWidth = band.width / count;
  return Array.from({ length: count }, (_, index) => {
    const frame = backdropPanelFrame(band, index);
    return {
      boxLeft: frame.left,
      boxWidth: frame.width,
      slot: frame.slot,
      left: index > 0 ? edge(index * panelWidth, band.leans[index - 1], band.cut, band.height) : null,
      right: index < count - 1 ? edge((index + 1) * panelWidth + 1, band.leans[index], band.cut, band.height) : null,
    };
  });
}

export function edgeClip(edge: VitrineEdge, side: 'left' | 'right', band: Size): EdgeClipGeometry {
  const reach = Math.ceil(Math.hypot(band.width, band.height / 2));
  const cos = Math.cos(edge.angle);
  const sin = Math.sin(edge.angle);
  const inward = (side === 'left' ? reach : -reach) / 2;
  const center = { x: edge.x + inward * cos, y: band.height / 2 + inward * sin };
  const toBand = { x: band.width / 2 - center.x, y: band.height / 2 - center.y };
  return {
    width: reach,
    height: reach * 2,
    outer: { x: center.x - reach / 2, y: center.y - reach },
    inner: {
      x: toBand.x * cos + toBand.y * sin + reach / 2 - band.width / 2,
      y: toBand.y * cos - toBand.x * sin + reach - band.height / 2,
    },
  };
}

export function coverTransform(box: BackdropFrame, image: Size, framing: BackdropFraming): CoverTransform {
  'worklet';
  const { width, height } = coverSize(box, image);
  const scale = backdropScale(framing.zoom, box, image);
  const left = framing.x * (box.width - scale * width);
  const top = framing.y * (box.height - scale * height);
  return {
    width,
    height,
    translateX: left + (scale * width) / 2 - width / 2,
    translateY: top + (scale * height) / 2 - height / 2,
    scale,
  };
}

export function handLayout(count: number, width: number) {
  const cardWidth = Math.min(150, width * 0.31);
  const step = cardWidth - HAND_OVERLAP;
  const total = cardWidth + step * (count - 1);
  return { cardWidth, step, inset: Math.max(HAND_MARGIN, (width - total) / 2), scrolls: total > width - HAND_MARGIN * 2 };
}

export function reorderSlot(startSlot: number, dy: number, rowHeight: number, count: number): number {
  'worklet';
  return Math.max(0, Math.min(count - 1, Math.round(startSlot + dy / rowHeight)));
}

export function movePositions(positions: Readonly<Record<string, number>>, id: string, to: number): Record<string, number> {
  'worklet';
  const from = positions[id];
  const next: Record<string, number> = {};
  for (const key of Object.keys(positions)) {
    const slot = positions[key];
    if (key === id) next[key] = to;
    else if (from < to && slot > from && slot <= to) next[key] = slot - 1;
    else if (from > to && slot >= to && slot < from) next[key] = slot + 1;
    else next[key] = slot;
  }
  return next;
}

export function orderFromPositions(positions: Readonly<Record<string, number>>): string[] {
  'worklet';
  return Object.keys(positions).sort((left, right) => positions[left] - positions[right]);
}

export function steppedValue(x: number, width: number, step = 5): number {
  'worklet';
  if (width <= 0) return 0;
  const raw = Math.min(1, Math.max(0, x / width)) * 100;
  return Math.round(raw / step) * step;
}
