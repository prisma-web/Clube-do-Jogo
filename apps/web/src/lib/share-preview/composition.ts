import { FAVORITE_FAN, favoriteFan, favoriteFanOffset, SHARE_IMAGE_SIZE, type FramePoint, type FrameSize } from "@clube-do-jogo/domain";

const CANVAS = SHARE_IMAGE_SIZE;
const COVER_RATIO = 2 / 3;

export interface SharePose extends FrameSize {
  x: number;
  y: number;
  tilt: number;
}

export type ShareMatrix = readonly [number, number, number, number, number, number];

export const SHARE_FAN_MAX = 5;
const FAN = {
  heights: [500, 470, 440, 420, 392],
  steps: [0, 292, 262, 226, 208],
  tilt: 1.5,
  drop: 2.4,
} as const;

export function shareFan(count: number): SharePose[] {
  const shown = Math.min(SHARE_FAN_MAX, Math.max(0, Math.trunc(count)));
  if (!shown) return [];
  const height = FAN.heights[shown - 1];
  const width = Math.round(height * COVER_RATIO);
  return Array.from({ length: shown }, (_, index) => {
    const offset = favoriteFanOffset(index, shown);
    const pose = favoriteFan(offset, shown);
    const drop = Math.min(FAVORITE_FAN.maxDrop, pose.drop) * FAN.drop;
    return {
      width,
      height,
      x: CANVAS.width / 2 + offset * FAN.steps[shown - 1] - width / 2,
      y: (CANVAS.height - height) / 2 + drop - (shown > 2 ? 14 : 0),
      tilt: shown > 1 ? pose.tilt * FAN.tilt : 0,
    };
  });
}

export const sharePortrait = { x: CANVAS.width / 2, y: 408, radius: 162, ring: 12 } as const;

const SIDE = { width: 198, height: 297, tuck: 2, step: 184, bottom: 38, crown: 44 } as const;

export function sharePortraitFan(count: number): SharePose[] {
  const shown = Math.min(4, Math.max(0, Math.trunc(count)));
  const { width, height } = SIDE;
  const base = CANVAS.height - SIDE.bottom - height;
  const middle = (shown - 1) / 2;
  return Array.from({ length: shown }, (_, index) => {
    const side = Math.sign(index - middle);
    if (!side) return { width, height, x: (CANVAS.width - width) / 2, y: SIDE.crown, tilt: 0 };
    const outward = Math.ceil(Math.abs(index - middle)) - 1;
    const center = CANVAS.width / 2 + side * (sharePortrait.radius - SIDE.tuck + width / 2 + outward * SIDE.step);
    return { width, height, x: center - width / 2, y: base + outward * 14, tilt: side * (3 + outward * 4) };
  });
}

export const SHARE_WALL_COVERS = 32;
const WALL = {
  columns: 8,
  left: -0.14,
  top: -0.46,
  width: 1.38,
  gap: 19.2,
  shift: 0.09,
  perspective: 1440,
  turn: { x: 22, y: -10, z: -12 },
} as const;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function project(point: FramePoint, center: FramePoint): FramePoint {
  const { x: ax, y: ay, z: az } = WALL.turn;
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(radians(ax)), Math.cos(radians(ax)), Math.sin(radians(ay)), Math.cos(radians(ay)), Math.sin(radians(az)), Math.cos(radians(az))];
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const x1 = dx * cz - dy * sz;
  const y1 = dx * sz + dy * cz;
  const x2 = x1 * cy;
  const z2 = -x1 * sy;
  const y3 = y1 * cx - z2 * sx;
  const z3 = y1 * sx + z2 * cx;
  const near = WALL.perspective / (WALL.perspective - z3);
  return { x: center.x + x2 * near, y: center.y + y3 * near };
}

export interface ShareWallTile extends FrameSize {
  matrix: ShareMatrix;
}

export function shareWall(count = SHARE_WALL_COVERS): ShareWallTile[] {
  const span = CANVAS.width * WALL.width;
  const width = (span - (WALL.columns - 1) * WALL.gap) / WALL.columns;
  const height = width / COVER_RATIO;
  const rows = Math.ceil(count / WALL.columns);
  const origin = { x: CANVAS.width * WALL.left, y: CANVAS.height * WALL.top };
  const center = { x: origin.x + span / 2, y: origin.y + (rows * height + (rows - 1) * WALL.gap) / 2 };
  return Array.from({ length: count }, (_, index) => {
    const x = origin.x + (index % WALL.columns) * (width + WALL.gap);
    const y = origin.y + Math.floor(index / WALL.columns) * (height + WALL.gap) + (index % 2 ? height * WALL.shift : 0);
    const at = (px: number, py: number) => project({ x: px, y: py }, center);
    const [topLeft, topRight, bottomLeft, bottomRight] = [at(x, y), at(x + width, y), at(x, y + height), at(x + width, y + height)];
    const across = { x: (topRight.x - topLeft.x + bottomRight.x - bottomLeft.x) / 2, y: (topRight.y - topLeft.y + bottomRight.y - bottomLeft.y) / 2 };
    const down = { x: (bottomLeft.x - topLeft.x + bottomRight.x - topRight.x) / 2, y: (bottomLeft.y - topLeft.y + bottomRight.y - topRight.y) / 2 };
    const middle = { x: (topLeft.x + topRight.x + bottomLeft.x + bottomRight.x) / 4, y: (topLeft.y + topRight.y + bottomLeft.y + bottomRight.y) / 4 };
    return {
      width,
      height,
      matrix: [
        across.x / width,
        across.y / width,
        down.x / height,
        down.y / height,
        middle.x - (across.x + down.x) / 2,
        middle.y - (across.y + down.y) / 2,
      ],
    };
  });
}
