import { FRAMING_ZOOM_MAX, FRAMING_ZOOM_MIN, type BackdropFraming } from './backdrop-tones';
import { coverSize, focusAfterPan, focusAfterZoom, type FramePoint, type FrameSize } from './cover-framing';
import type { CoverTone } from './cover-tone';

export const BACKDROP_BASE_SCALE = 1.1;

export const COVER_CURVE = { below: 0.14, side: 0.45, radiusX: 2.6, radiusY: 0.69, clear: 0.565 } as const;

export interface BackdropFrame extends FrameSize {
  slot: number;
}

export function backdropLeavesGaps(zoom: number): boolean {
  'worklet';
  return BACKDROP_BASE_SCALE * zoom < 1;
}

function wholeCoverScale(frame: BackdropFrame, image: FrameSize | null | undefined): number {
  'worklet';
  if (!image || !(image.width > 0) || !(image.height > 0)) return BACKDROP_BASE_SCALE;
  return Math.min(frame.slot, (frame.height * image.width) / image.height) / coverSize(frame, image).width;
}

export function backdropScale(zoom: number, frame: BackdropFrame, image: FrameSize | null | undefined): number {
  'worklet';
  const scale = BACKDROP_BASE_SCALE * zoom;
  return scale >= 1 ? scale : Math.max(scale, Math.min(1, wholeCoverScale(frame, image)));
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

export const CUT_LIMIT = 200;
const CUT_GRIP_DEPTH = 0.16;

export function backdropLeans(count: number, seed: string, cuts?: readonly number[] | null): number[] {
  const next = random(seed);
  const first = next() < 0.5 ? 1 : -1;
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => {
    const automatic = (index % 2 ? -first : first) * (0.45 + next() * 1.1);
    const chosen = cuts?.[index];
    return chosen === undefined ? automatic : chosen / 100;
  });
}

export function leanCut(leans: readonly number[], index: number, lean: number): number[] {
  'worklet';
  return leans.map((current, at) => Math.round(Math.min(CUT_LIMIT, Math.max(-CUT_LIMIT, (at === index ? lean : current) * 100))));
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

export function cutGrip(band: BackdropBand, index: number): FramePoint {
  'worklet';
  return { x: seam(band, index + 1, CUT_GRIP_DEPTH), y: band.height * CUT_GRIP_DEPTH };
}

export function cutGripAt(band: BackdropBand, point: FramePoint, reach: number): number | null {
  'worklet';
  let nearest: number | null = null;
  let closest = reach;
  for (let index = 0; index < band.leans.length; index++) {
    const grip = cutGrip(band, index);
    const away = Math.hypot(grip.x - point.x, grip.y - point.y);
    if (away > closest) continue;
    closest = away;
    nearest = index;
  }
  return nearest;
}

export function leanAfterDrag(band: BackdropBand, lean: number, dx: number): number {
  'worklet';
  return lean + dx / (band.cut * (1 - 2 * CUT_GRIP_DEPTH));
}

export function backdropPanelOutline(band: BackdropBand, index: number): FramePoint[] {
  'worklet';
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

export function backdropPanelFrame(band: BackdropBand, index: number): BackdropFrame & { left: number } {
  'worklet';
  const slot = band.width / (band.leans.length + 1);
  return { left: index * slot - 2 * band.cut, width: slot + 4 * band.cut, height: band.height, slot };
}

export function framingZoomMin(frame: BackdropFrame, image: FrameSize | null | undefined): number {
  'worklet';
  return Math.max(FRAMING_ZOOM_MIN, Math.min(1, wholeCoverScale(frame, image) / BACKDROP_BASE_SCALE));
}

export function framingAfterPan(
  framing: BackdropFraming,
  delta: FramePoint,
  frame: BackdropFrame,
  image: FrameSize | null | undefined,
): BackdropFraming {
  'worklet';
  return { ...focusAfterPan(framing, delta, frame, image, backdropScale(framing.zoom, frame, image)), zoom: framing.zoom };
}

export function framingAfterZoom(
  framing: BackdropFraming,
  zoom: number,
  at: FramePoint,
  frame: BackdropFrame,
  image: FrameSize | null | undefined,
): BackdropFraming {
  'worklet';
  const next = Math.min(FRAMING_ZOOM_MAX, Math.max(framingZoomMin(frame, image), zoom));
  const focus = focusAfterZoom(framing, backdropScale(framing.zoom, frame, image), backdropScale(next, frame, image), at, frame, image);
  return { x: focus.x, y: focus.y, zoom: next };
}

const TARGET_LUMINANCE = 0.3;
const UNSAMPLED_LEVEL = 0.9;

export function backdropLevel(sample: Pick<CoverTone, 'luminance'> | null | undefined): number {
  return sample ? Math.min(1.7, Math.max(0.6, TARGET_LUMINANCE / Math.max(0.04, sample.luminance))) : UNSAMPLED_LEVEL;
}

export const BACKDROP_GAPS_BLUR = 12;
export const BACKDROP_GAPS_DIM = 0.55;
export const BACKDROP_WHOLE_SHADOW = { blur: 28, opacity: 0.7 } as const;

export interface BackdropRect extends FramePoint, FrameSize {}

export function backdropCoverRect(box: FrameSize, image: FrameSize, framing: BackdropFraming): BackdropRect {
  'worklet';
  const cover = coverSize(box, image);
  const originX = box.width * framing.x;
  const originY = box.height * framing.y;
  const x = (box.width - cover.width) * framing.x;
  const y = (box.height - cover.height) * framing.y;
  const zoom = BACKDROP_BASE_SCALE * framing.zoom;
  return { x: originX + (x - originX) * zoom, y: originY + (y - originY) * zoom, width: cover.width * zoom, height: cover.height * zoom };
}

export function backdropBackRect(box: FrameSize, image: FrameSize): BackdropRect {
  'worklet';
  const cover = coverSize(box, image);
  const width = cover.width * BACKDROP_BASE_SCALE;
  const height = cover.height * BACKDROP_BASE_SCALE;
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height };
}

export function backdropWholeRect(box: FrameSize, image: FrameSize, framing: BackdropFraming, cut: number): BackdropRect {
  'worklet';
  const ratio = image.width > 0 && image.height > 0 ? image.width / image.height : 1;
  const scaled = Math.max(box.width, box.height * ratio) * BACKDROP_BASE_SCALE * framing.zoom;
  const width = Math.max(scaled, Math.min(box.width - 4 * cut, box.height * ratio));
  const height = width / ratio;
  return { x: (box.width - width) * framing.x, y: (box.height - height) * framing.y, width, height };
}
