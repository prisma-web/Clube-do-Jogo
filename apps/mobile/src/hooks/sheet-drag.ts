export const SHEET_DISMISS_DISTANCE = 180;
export const SHEET_DISMISS_RATIO = 1 / 3;
export const SHEET_DISMISS_VELOCITY = 400;
export const SHEET_UPWARD_RESISTANCE = 0.15;
export const SHEET_CONTENT_ACTIVATE = 6;

export function sheetDragOffset(translationY: number): number {
  'worklet';
  return translationY >= 0 ? translationY : translationY * SHEET_UPWARD_RESISTANCE;
}

export function shouldDismissSheet(moved: number, velocityY: number, sheetHeight: number): boolean {
  'worklet';
  if (moved <= 0 || velocityY <= -SHEET_DISMISS_VELOCITY) return false;
  if (velocityY >= SHEET_DISMISS_VELOCITY) return true;
  const ratio = sheetHeight > 0 ? sheetHeight * SHEET_DISMISS_RATIO : SHEET_DISMISS_DISTANCE;
  return moved > Math.min(SHEET_DISMISS_DISTANCE, ratio);
}

export function contentDragsSheet(scrollOffset: number, keyboardHeight: number): boolean {
  'worklet';
  return scrollOffset < 1 && keyboardHeight <= 0;
}
