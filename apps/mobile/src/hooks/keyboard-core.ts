export const KEYBOARD_GAP = 12;

export function keyboardOverlap(keyboardHeight: number, windowHeight: number, viewBottom: number): number {
  'worklet';
  if (keyboardHeight <= 0) return 0;
  return Math.max(0, keyboardHeight - Math.max(0, windowHeight - viewBottom));
}

export type RevealTarget = {
  offset: number;
  viewport: number;
  overlap: number;
  top: number;
  bottom: number;
  gap?: number;
};

export function revealOffset({ offset, viewport, overlap, top, bottom, gap: requestedGap }: RevealTarget): number | null {
  'worklet';
  const gap = requestedGap ?? KEYBOARD_GAP;
  const visible = viewport - overlap;
  if (visible <= gap * 2 || bottom <= top) return null;
  const visibleBottom = offset + visible - gap;
  if (bottom <= visibleBottom) return null;
  const next = Math.min(bottom - visible + gap, top - gap);
  return next > offset + 0.5 ? next : null;
}
