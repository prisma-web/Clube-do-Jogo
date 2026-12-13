export const FAVORITE_FAN_MAX = 3;
export const FAVORITE_FAN = { tilt: 3, drop: 4, maxTilt: 6, maxDrop: 16, single: -2 } as const;

export interface FavoriteFanPose {
  tilt: number;
  drop: number;
}

export function favoriteFan(offset: number, count: number): FavoriteFanPose {
  'worklet';
  if (count === 1) return { tilt: FAVORITE_FAN.single, drop: 0 };
  return {
    tilt: Math.max(-FAVORITE_FAN.maxTilt, Math.min(FAVORITE_FAN.maxTilt, offset * FAVORITE_FAN.tilt)),
    drop: Math.min(FAVORITE_FAN.maxDrop, offset * offset * FAVORITE_FAN.drop),
  };
}

export function favoriteFanOffset(index: number, count: number): number {
  'worklet';
  return index - (count - 1) / 2;
}

export function favoriteHandOffset(cardCenter: number, scroll: number, viewport: number, step: number): number {
  'worklet';
  return step > 0 ? (cardCenter - scroll - viewport / 2) / step : 0;
}
