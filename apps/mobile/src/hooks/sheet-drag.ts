export const SHEET_DISMISS_DISTANCE = 96;
export const SHEET_DISMISS_RATIO = 0.25;
export const SHEET_DISMISS_VELOCITY = 900;
export const SHEET_UPWARD_RESISTANCE = 0.15;

export function sheetDragOffset(translationY: number): number {
  'worklet';
  return translationY >= 0 ? translationY : translationY * SHEET_UPWARD_RESISTANCE;
}

export function shouldDismissSheet(translationY: number, velocityY: number, sheetHeight: number): boolean {
  'worklet';
  if (translationY <= 0) return false;
  if (velocityY >= SHEET_DISMISS_VELOCITY) return true;
  if (velocityY <= -SHEET_DISMISS_VELOCITY / 2) return false;
  const distance = Math.min(SHEET_DISMISS_DISTANCE, Math.max(0, sheetHeight) * SHEET_DISMISS_RATIO || SHEET_DISMISS_DISTANCE);
  return translationY >= distance;
}
