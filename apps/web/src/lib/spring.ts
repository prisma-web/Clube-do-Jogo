const FRAME = 1 / 60;
const LONGEST = 1.5;

export interface SpringState {
  y: number;
  v: number;
}

export type Spring = (seconds: number) => SpringState;

export function spring(from: number, velocity: number, to: number, duration: number, { overshoot = true } = {}): Spring {
  const a = from - to;
  let w = (2 * Math.PI) / duration;
  if (!overshoot && velocity * a < 0 && Math.abs(velocity) > w * Math.abs(a))
    w = Math.min(Math.abs(velocity) / Math.max(Math.abs(a), 1), 60);
  let b = velocity + w * a;
  if (!overshoot && b * a < 0) b = 0;
  return (s) => ({ y: to + (a + b * s) * Math.exp(-w * s), v: (b - w * (a + b * s)) * Math.exp(-w * s) });
}

export function sampleSpring(at: Spring, done: (y: number) => boolean) {
  const frames = [at(0).y];
  for (let s = FRAME; s < LONGEST; s += FRAME) {
    const { y } = at(s);
    if (done(y)) break;
    frames.push(y);
  }
  return frames;
}

export const framesDuration = (frames: readonly unknown[]) => (frames.length - 1) * FRAME * 1000;
