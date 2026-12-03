export interface FrameSize {
  width: number;
  height: number;
}

export interface FramePoint {
  x: number;
  y: number;
}

function clamp01(value: number) {
  'worklet';
  return Math.min(1, Math.max(0, value));
}
const EPSILON = 1e-6;

export function coverSize(frame: FrameSize, image: FrameSize | null | undefined): FrameSize {
  'worklet';
  if (!image || !(image.width > 0) || !(image.height > 0)) return { width: frame.width, height: frame.height };
  const scale = Math.max(frame.width / image.width, frame.height / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

export function coverPanRoom(frame: FrameSize, image: FrameSize | null | undefined, scale: number): FramePoint {
  'worklet';
  const cover = coverSize(frame, image);
  return { x: cover.width * scale - frame.width, y: cover.height * scale - frame.height };
}

export function focusAfterPan(
  focus: FramePoint,
  delta: FramePoint,
  frame: FrameSize,
  image: FrameSize | null | undefined,
  scale: number,
): FramePoint {
  'worklet';
  const room = coverPanRoom(frame, image, scale);
  const shift = (value: number, by: number, space: number) => (Math.abs(space) > EPSILON ? value - by / space : value);
  return { x: clamp01(shift(focus.x, delta.x, room.x)), y: clamp01(shift(focus.y, delta.y, room.y)) };
}

export function focusAfterZoom(
  focus: FramePoint,
  scale: number,
  nextScale: number,
  at: FramePoint,
  frame: FrameSize,
  image: FrameSize | null | undefined,
): FramePoint {
  'worklet';
  const before = coverPanRoom(frame, image, scale);
  const after = coverPanRoom(frame, image, nextScale);
  const cover = coverSize(frame, image);
  const axis = (value: number, point: number, room: number, nextRoom: number, length: number) => {
    if (Math.abs(nextRoom) <= EPSILON || !(scale > 0) || !(length > 0)) return value;
    const content = (point + value * room) / scale;
    return clamp01((nextScale * content - point) / nextRoom);
  };
  return {
    x: axis(focus.x, at.x, before.x, after.x, cover.width),
    y: axis(focus.y, at.y, before.y, after.y, cover.height),
  };
}
