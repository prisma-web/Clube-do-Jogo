export type HoldWheelShape = 'full' | 'half';

export interface HoldWheelViewport {
  width: number;
  height: number;
}

export interface HoldWheelGeometry {
  full: boolean;
  n: number;
  span: number;
  R0: number;
  R1: number;
  R: number;
  labelW: number;
}

export interface HoldWheelHub {
  cx: number;
  cy: number;
}

export const HOLD_WHEEL = {
  SLACK: 25,
  BAND: 64,
  HUB: 30,
  GAP: 4,
  MARGIN: 8,
  PUSH: 6,
  OUT: 5,
  CAPTION: 48,
  REACH: 64,
} as const;

export function holdWheelGeometry(shape: HoldWheelShape | undefined, n: number, viewport: HoldWheelViewport): HoldWheelGeometry {
  const { BAND, MARGIN, PUSH, OUT } = HOLD_WHEEL;
  const full = shape === 'full';
  const span = (full ? 360 : 180) / Math.max(1, n);
  const fit = viewport.width / 2 - MARGIN - PUSH - 2 - BAND / 2;
  const mid = Math.max(86, Math.min(136, fit, (76 * n) / (full ? 2 * Math.PI : Math.PI)));
  const R0 = mid - BAND / 2;
  const R1 = mid + BAND / 2;
  const chord = 2 * (mid + OUT) * Math.sin(((Math.min(span, 120) / 2) * Math.PI) / 180);
  return { full, n, span, R0, R1, R: R1 + PUSH + 2, labelW: Math.max(40, Math.min(84, chord - 4)) };
}

export const holdWheelAngle = (g: HoldWheelGeometry, i: number) => (g.full ? 90 - g.span * i : 180 - g.span * (i + 0.5));

export function holdWheelIndexAt(g: HoldWheelGeometry, a: number) {
  if (g.full) return ((Math.round((90 - a) / g.span) % g.n) + g.n) % g.n;
  return Math.min(g.n - 1, Math.max(0, Math.floor((180 - a) / g.span)));
}

export function holdWheelNearestWedge(g: HoldWheelGeometry, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d < HOLD_WHEEL.HUB || d > g.R1 + HOLD_WHEEL.REACH) return null;
  let a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (!g.full && a < 0) {
    if (a > -HOLD_WHEEL.SLACK) a = 0;
    else if (a < -180 + HOLD_WHEEL.SLACK) a = 180;
    else return null;
  }
  return holdWheelIndexAt(g, a);
}

export function holdWheelWedgeAt(g: HoldWheelGeometry, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d > g.R1 + 8 || d < g.R0 - 4 || (!g.full && dy > 4)) return null;
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  return holdWheelIndexAt(g, g.full ? a : Math.max(0, Math.min(180, a)));
}

export function holdWheelHub(g: HoldWheelGeometry, x: number, y: number, viewport: HoldWheelViewport): HoldWheelHub {
  const { MARGIN, CAPTION } = HOLD_WHEEL;
  const { width: vw, height: vh } = viewport;
  const cx = vw < 2 * (g.R + MARGIN) ? vw / 2 : Math.max(g.R + MARGIN, Math.min(vw - g.R - MARGIN, x));
  const top = g.R + MARGIN + CAPTION;
  const cy = g.full ? Math.max(top, Math.min(vh - g.R - MARGIN, y)) : Math.max(top, y);
  return { cx, cy };
}

export function holdWheelAim(g: HoldWheelGeometry, origin: { x: number; y: number }, x: number, y: number, viewport: HoldWheelViewport) {
  const { cx, cy } = holdWheelHub(g, origin.x, origin.y, viewport);
  const reached = Math.min(1, Math.hypot(x - origin.x, y - origin.y) / g.R0);
  return holdWheelNearestWedge(g, x - origin.x - (cx - origin.x) * reached, y - origin.y - (cy - origin.y) * reached);
}

export function holdWheelWedgePath(g: HoldWheelGeometry, a: number) {
  const pt = (r: number, deg: number): [number, number] => [
    g.R + r * Math.cos((deg * Math.PI) / 180),
    g.R - r * Math.sin((deg * Math.PI) / 180),
  ];
  const half = g.span / 2;
  const ho = half - ((HOLD_WHEEL.GAP / 2 / g.R1) * 180) / Math.PI;
  const hi = half - ((HOLD_WHEEL.GAP / 2 / g.R0) * 180) / Math.PI;
  const [x1, y1] = pt(g.R1, a + ho);
  const [x2, y2] = pt(g.R1, a - ho);
  const [x3, y3] = pt(g.R0, a - hi);
  const [x4, y4] = pt(g.R0, a + hi);
  const large = 2 * ho > 180 ? 1 : 0;
  return `M${x1},${y1} A${g.R1},${g.R1} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${g.R0},${g.R0} 0 ${large} 0 ${x4},${y4} Z`;
}
