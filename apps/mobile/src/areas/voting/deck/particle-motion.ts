import { phase } from './entrance';
import { DECK_STYLE, DECK_TIMELINE as E } from './style';

export const PARTICLE_CELL = 64;
const CELL = PARTICLE_CELL;
const GOLDEN = 2.399963;

function scatter(i: number, factor: number): number {
  'worklet';
  return (i * factor) % 1;
}

export function placeParticles(xforms: readonly { set(scos: number, ssin: number, tx: number, ty: number): void }[], t: number, width: number, height: number) {
  'worklet';
  const cx = width / 2;
  const cy = height / 2;
  const reach = width * DECK_STYLE.particles.reach;
  const charging = t >= E.chargeAt && t < E.dealStart;
  const bursting = t >= E.burstAt && t < E.burstAt + DECK_STYLE.burst.life;
  for (let i = 0; i < xforms.length; i++) {
    const a = i * GOLDEN;
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.569840);
    let r = 0;
    let turn = 0;
    let drop = 0;
    let size = 0;
    if (charging) {
      const window = E.dealStart - E.chargeAt;
      const p = phase(t, E.chargeAt + near * window * 0.4, window * 0.6);
      r = reach * (0.55 + 0.75 * far) * (1 - p * p * 0.96);
      turn = p * p * 2.8;
      size = Math.min(1, p * 4) * (1 - phase(p, 0.92, 0.08)) * (0.6 + 0.9 * near);
    } else if (bursting) {
      const p = phase(t, E.burstAt, DECK_STYLE.burst.life * (0.65 + 0.35 * near));
      const out = 1 - (1 - p) * (1 - p) * (1 - p);
      r = reach * (0.12 + (0.35 + 0.95 * far) * out);
      turn = out * 0.5;
      drop = p * p * height * 0.22;
      size = (1 - p) * (0.7 + 1.1 * near);
    }
    const angle = a + turn + scatter(i, 0.324718) * 1.4;
    const scale = (DECK_STYLE.particles.size * size) / CELL;
    const scos = scale * Math.cos(turn * 2);
    const ssin = scale * Math.sin(turn * 2);
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r * 1.15 + drop;
    xforms[i].set(scos, ssin, x - (scos - ssin) * (CELL / 2), y - (ssin + scos) * (CELL / 2));
  }
}
