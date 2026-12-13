import { phase } from './entrance';
import { PARTICLE_CELL as CELL } from './particle-motion';
import { DECK_FINALE } from './style';

const GOLDEN = 2.399963;

interface Placed {
  set(scos: number, ssin: number, tx: number, ty: number): void;
}

function scatter(i: number, factor: number): number {
  'worklet';
  return (i * factor) % 1;
}

function put(xform: Placed, size: number, angle: number, x: number, y: number) {
  'worklet';
  const scale = size / CELL;
  const scos = scale * Math.cos(angle);
  const ssin = scale * Math.sin(angle);
  xform.set(scos, ssin, x - (scos - ssin) * (CELL / 2), y - (ssin + scos) * (CELL / 2));
}

export function placePops(xforms: readonly Placed[], t: number, width: number, height: number, markX: number, markY: number) {
  'worklet';
  const { pops, popSize, popLife } = DECK_FINALE;
  const share = Math.ceil(xforms.length / pops.length);
  for (let i = 0; i < xforms.length; i++) {
    const pop = pops[Math.floor(i / share)];
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const p = phase(t, pop.at, popLife * (0.65 + 0.35 * near));
    const out = 1 - (1 - p) * (1 - p) * (1 - p);
    const reach = width * pop.reach * (0.25 + 0.75 * far) * out;
    const angle = i * GOLDEN;
    const x = (pop.x === null ? markX : width * pop.x) + Math.cos(angle) * reach;
    const y = (pop.y === null ? markY : height * pop.y) + Math.sin(angle) * reach + p * p * height * 0.1;
    put(xforms[i], p > 0 && p < 1 ? popSize * (1 - p) * (0.6 + near) : 0, p * 3 + i, x, y);
  }
}

export function placeConfetti(xforms: readonly Placed[], t: number, width: number, height: number) {
  'worklet';
  const { life, confettiSize, confettiFall } = DECK_FINALE;
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const start = scatter(i, 0.324718) * (life - confettiFall);
    const p = phase(t, start, confettiFall * (0.75 + 0.25 * near));
    const x = width * scatter(i, 0.618034) + Math.sin(p * (5 + far * 6) + i) * (10 + 26 * far);
    const y = -24 + p * (height * (0.7 + 0.4 * near) + 24);
    const size = p > 0 && p < 1 ? confettiSize * (0.7 + 0.6 * far) * (1 - phase(p, 0.75, 0.25)) : 0;
    put(xforms[i], size, p * (6 + near * 9) + i, x, y);
  }
}

export function tossedCard(index: number, t: number, width: number, height: number): { x: number; y: number; turn: number; shown: boolean } {
  'worklet';
  const { cards, cardStagger, cardFlight } = DECK_FINALE;
  const side = index % 2 ? -1 : 1;
  const p = phase(t, index * cardStagger, cardFlight);
  const lane = Math.floor(index / 2) / Math.max(1, Math.ceil(cards / 2) - 1);
  const x = width * (0.5 - side * 0.62) + side * width * (0.3 + 0.55 * lane) * p;
  const y = height * 1.12 - 4 * p * (1 - p * 0.55) * height * (0.42 + 0.14 * lane) + p * p * height * 0.1;
  return { x, y, turn: side * (p * (2.2 + lane * 2.4) - 0.5), shown: p > 0 && p < 1 };
}
