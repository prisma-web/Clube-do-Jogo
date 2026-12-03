import {
  backdropPanelFrame,
  backdropScale,
  clampFramingZoom,
  coverSize,
  type BackdropBand,
  type BackdropFraming,
  type FrameSize,
} from '@clube-do-jogo/domain';

export const VITRINE_HEIGHT = 168;
export const VITRINE_CUT = 48;
export const VITRINE_COVER_SIZE = { width: 264, height: 374 } as const;

export type Size = FrameSize;

export interface VitrineEdge {
  x: number;
  topOffset: number;
  skewDeg: number;
}

export interface VitrinePanelGeometry {
  boxLeft: number;
  boxWidth: number;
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
  return { x, topOffset, skewDeg: (Math.atan((-2 * topOffset) / height) * 180) / Math.PI };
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
      left: index > 0 ? edge(index * panelWidth, band.leans[index - 1], band.cut, band.height) : null,
      right: index < count - 1 ? edge((index + 1) * panelWidth + 1, band.leans[index], band.cut, band.height) : null,
    };
  });
}

export function coverTransform(box: Size, image: Size, framing: BackdropFraming): CoverTransform {
  'worklet';
  const { width, height } = coverSize(box, image);
  const scale = backdropScale(framing.zoom);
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

export function framingAfterPinch(start: BackdropFraming, scale: number): BackdropFraming {
  'worklet';
  return { x: start.x, y: start.y, zoom: clampFramingZoom(start.zoom * scale) };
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
