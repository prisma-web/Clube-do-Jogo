import { compositeOver, parseColor } from '@clube-do-jogo/domain';

const OWN_TINT = 0.18;

export function ownBubbleColor(colors: { violet400: string; bubble: string }): string {
  const accent = parseColor(colors.violet400);
  const base = parseColor(colors.bubble);
  if (!accent || !base) return colors.bubble;
  const { r, g, b } = compositeOver({ ...accent, a: OWN_TINT }, base);
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}
