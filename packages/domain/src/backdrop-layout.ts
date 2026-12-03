import { FRAMING_ZOOM_MAX, FRAMING_ZOOM_MIN, type BackdropFraming } from './backdrop-tones';
import { focusAfterPan, focusAfterZoom, type FramePoint, type FrameSize } from './cover-framing';

export const BACKDROP_BASE_SCALE = 1.1;

export function backdropScale(zoom: number): number {
  'worklet';
  return BACKDROP_BASE_SCALE * zoom;
}

function random(seed: string) {
  let state = [...seed].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761) >>> 0, 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function backdropLeans(count: number, seed: string): number[] {
  const next = random(seed);
  const first = next() < 0.5 ? 1 : -1;
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => (index % 2 ? -first : first) * (0.45 + next() * 1.1));
}

export interface BackdropBand {
  width: number;
  height: number;
  cut: number;
  leans: readonly number[];
}

function seam(band: BackdropBand, index: number, depth: number) {
  'worklet';
  const count = band.leans.length + 1;
  if (index <= 0) return 0;
  if (index >= count) return band.width;
  return (index * band.width) / count + band.leans[index - 1] * band.cut * (1 - 2 * depth);
}

export function backdropPanelOutline(band: BackdropBand, index: number): FramePoint[] {
  return [
    { x: seam(band, index, 0), y: 0 },
    { x: seam(band, index + 1, 0), y: 0 },
    { x: seam(band, index + 1, 1), y: band.height },
    { x: seam(band, index, 1), y: band.height },
  ];
}

export function backdropPanelAt(band: BackdropBand, point: FramePoint): number {
  'worklet';
  const count = band.leans.length + 1;
  const depth = band.height > 0 ? Math.min(1, Math.max(0, point.y / band.height)) : 0;
  for (let index = 1; index < count; index++) if (point.x < seam(band, index, depth)) return index - 1;
  return count - 1;
}

export function backdropPanelFrame(band: BackdropBand, index: number): { left: number; width: number; height: number } {
  const slot = band.width / (band.leans.length + 1);
  return { left: index * slot - 2 * band.cut, width: slot + 4 * band.cut, height: band.height };
}

export function clampFramingZoom(zoom: number): number {
  'worklet';
  return Math.min(FRAMING_ZOOM_MAX, Math.max(FRAMING_ZOOM_MIN, zoom));
}

export function framingAfterPan(
  framing: BackdropFraming,
  delta: FramePoint,
  frame: FrameSize,
  image: FrameSize | null | undefined,
): BackdropFraming {
  'worklet';
  return { ...focusAfterPan(framing, delta, frame, image, backdropScale(framing.zoom)), zoom: framing.zoom };
}

export function framingAfterZoom(
  framing: BackdropFraming,
  zoom: number,
  at: FramePoint,
  frame: FrameSize,
  image: FrameSize | null | undefined,
): BackdropFraming {
  'worklet';
  const next = clampFramingZoom(zoom);
  const focus = focusAfterZoom(framing, backdropScale(framing.zoom), backdropScale(next), at, frame, image);
  return { x: focus.x, y: focus.y, zoom: next };
}
