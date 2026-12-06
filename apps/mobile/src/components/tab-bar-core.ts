export const TAB_BAR_HEIGHT = 52;
export const TAB_BAR_MAX_WIDTH = 336;
export const TAB_BAR_PADDING = 4;
const EDGE_GAP = 8;
const SYSTEM_BUTTONS = 40;

export function tabBarBottom(safeBottom: number): number {
  if (safeBottom >= SYSTEM_BUTTONS) return safeBottom + EDGE_GAP;
  return Math.max(EDGE_GAP, safeBottom - EDGE_GAP);
}

export function tabBarSpace(safeBottom: number): number {
  return tabBarBottom(safeBottom) + TAB_BAR_HEIGHT;
}
