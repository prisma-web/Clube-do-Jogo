const FLICK = 0.4;
const FAR = 180;

export function shouldDismissSheet({ moved, speed, height }: { moved: number; speed: number; height: number }) {
  if (speed < -FLICK) return false;
  return speed >= FLICK || moved > Math.min(height / 3, FAR);
}
