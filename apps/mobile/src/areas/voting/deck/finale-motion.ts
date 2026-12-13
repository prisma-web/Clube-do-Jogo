import { DECK_FINALE } from './style';

export function tossedCard(index: number, t: number, width: number, height: number, fromY: number, reach: number): { x: number; y: number; turn: number; shown: boolean } {
  'worklet';
  const { cards, cardStagger, impactAt, hold, launch, spread, gravity } = DECK_FINALE;
  const start = impactAt + hold + index * cardStagger;
  const seconds = Math.max(0, t - start) / 1000;
  const fan = cards > 1 ? (index / (cards - 1)) * 2 - 1 : 0;
  const rise = launch * (index % 2 ? 1.12 : 0.92);
  const x = width * (0.5 + fan * spread * seconds);
  const y = fromY + height * (-rise * seconds + (gravity * seconds * seconds) / 2);
  return { x, y, turn: fan * (1.6 + 2.2 * seconds) * seconds, shown: t >= start && y - reach < height };
}
