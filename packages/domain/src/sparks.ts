import type { ThemeId } from './themes';

export type BurstShape = 'spark' | 'firefly';

export interface BurstParticle {
  angle: number;
  reach: number;
  size: number;
  delay: number;
  tone: number;
  sway: number;
}

export interface Burst {
  shape: BurstShape;
  colors: readonly string[];
  duration: number;
  fall: number;
  particles: readonly BurstParticle[];
}

export const BURST_LAYER = 200;
export const BURST_PARTICLES = 12;

const spread = (index: number, salt: number) => ((index * salt) % 17) / 16;

function particles(count: number, arc: number, reach: readonly [number, number], size: readonly [number, number], delay: number): BurstParticle[] {
  return Array.from({ length: count }, (_, i) => ({
    angle: -Math.PI / 2 - arc / 2 + (arc * (i + 0.5)) / count + (spread(i, 5) - 0.5) * 0.35,
    reach: reach[0] + (reach[1] - reach[0]) * spread(i, 7),
    size: size[0] + (size[1] - size[0]) * spread(i, 11),
    delay: delay * spread(i, 3),
    tone: i % 3,
    sway: spread(i, 13) - 0.5,
  }));
}

const BURSTS: Partial<Record<ThemeId, Burst>> = {
  'cosmic-campfire': { shape: 'spark', colors: ['#ffd9a0', '#f0a35a', '#e2662c'], duration: 560, fall: 34, particles: particles(BURST_PARTICLES, Math.PI * 1.5, [38, 82], [7, 12], 0.12) },
  'luminous-grove': { shape: 'firefly', colors: ['#ddfbff', '#55ddf4', '#b8f7a1'], duration: 900, fall: -18, particles: particles(9, Math.PI * 2, [24, 62], [10, 17], 0.22) },
};

export const themeBurst = (theme: ThemeId): Burst | null => BURSTS[theme] ?? null;

export interface ParticlePose {
  x: number;
  y: number;
  angle: number;
  scale: number;
  opacity: number;
}

export function particlePose(particle: BurstParticle, shape: BurstShape, fall: number, progress: number): ParticlePose {
  'worklet';
  const t = Math.min(1, Math.max(0, (progress - particle.delay) / (1 - particle.delay)));
  if (t <= 0 || t >= 1) return { x: 0, y: 0, angle: particle.angle, scale: 0, opacity: 0 };
  const out = 1 - (1 - t) * (1 - t) * (1 - t);
  const dx = Math.cos(particle.angle) * particle.reach;
  const dy = Math.sin(particle.angle) * particle.reach;
  if (shape === 'spark') {
    const x = dx * out;
    const y = dy * out + fall * t * t;
    return { x, y, angle: Math.atan2(3 * (1 - t) * (1 - t) * dy + 2 * fall * t, 3 * (1 - t) * (1 - t) * dx), scale: 1 - 0.55 * t, opacity: 1 - t * t };
  }
  const drift = Math.sin(t * Math.PI * 2) * particle.sway * 14;
  const glow = Math.sin(t * Math.PI);
  return { x: dx * out + drift, y: dy * out + fall * t, angle: 0, scale: 0.6 + 0.4 * glow, opacity: glow * (0.75 + 0.25 * Math.cos(t * Math.PI * 5 + particle.sway * 6)) };
}
