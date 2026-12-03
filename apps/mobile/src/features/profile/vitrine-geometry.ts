import { FRAMING_ZOOM_MAX, FRAMING_ZOOM_MIN, type BackdropFraming } from '@clube-do-jogo/domain';

export const VITRINE_HEIGHT = 168;
export const VITRINE_CUT = 48;
export const VITRINE_BASE_SCALE = 1.1;
export const VITRINE_COVER_SIZE = { width: 264, height: 374 } as const;

export type Size = { width: number; height: number };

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

export function vitrinePanels(leans: readonly number[], width: number, height: number, cut = VITRINE_CUT): VitrinePanelGeometry[] {
  const count = leans.length + 1;
  const panelWidth = width / count;
  return Array.from({ length: count }, (_, index) => ({
    boxLeft: index * panelWidth - 2 * cut,
    boxWidth: panelWidth + 4 * cut,
    left: index > 0 ? edge(index * panelWidth, leans[index - 1], cut, height) : null,
    right: index < count - 1 ? edge((index + 1) * panelWidth + 1, leans[index], cut, height) : null,
  }));
}

export function edgeXAt(line: VitrineEdge, y: number, height: number): number {
  'worklet';
  return line.x + line.topOffset * (1 - (2 * y) / height);
}

export function vitrinePanelAt(x: number, y: number, panels: readonly VitrinePanelGeometry[], height: number): number {
  'worklet';
  let index = 0;
  for (let panel = 1; panel < panels.length; panel += 1) {
    const line = panels[panel].left;
    if (line && x >= edgeXAt(line, y, height)) index = panel;
  }
  return index;
}

export function coverTransform(box: Size, image: Size, framing: BackdropFraming): CoverTransform {
  'worklet';
  const fit = Math.max(box.width / image.width, box.height / image.height);
  const width = image.width * fit;
  const height = image.height * fit;
  const scale = VITRINE_BASE_SCALE * framing.zoom;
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

const unit = (value: number) => {
  'worklet';
  return Math.min(1, Math.max(0, value));
};

export function framingAfterPan(start: BackdropFraming, dx: number, dy: number, box: Size, image: Size): BackdropFraming {
  'worklet';
  const cover = coverTransform(box, image, start);
  const spanX = box.width - cover.scale * cover.width;
  const spanY = box.height - cover.scale * cover.height;
  return {
    x: spanX < 0 ? unit(start.x + dx / spanX) : start.x,
    y: spanY < 0 ? unit(start.y + dy / spanY) : start.y,
    zoom: start.zoom,
  };
}

export function framingAfterPinch(start: BackdropFraming, scale: number): BackdropFraming {
  'worklet';
  const zoom = Math.min(FRAMING_ZOOM_MAX, Math.max(FRAMING_ZOOM_MIN, start.zoom * scale));
  return { x: start.x, y: start.y, zoom: Math.round(zoom * 1000) / 1000 };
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

export function moveInList<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function steppedValue(x: number, width: number, step = 5): number {
  'worklet';
  if (width <= 0) return 0;
  const raw = Math.min(1, Math.max(0, x / width)) * 100;
  return Math.round(raw / step) * step;
}
