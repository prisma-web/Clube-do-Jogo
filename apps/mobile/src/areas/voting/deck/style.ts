export const DECK_STYLE = {
  frame: { width: 0.044, radius: 0.068, holo: 0.5 },
  foil: { strength: 1, moving: 1.15, edgeMoving: 0.7, glareMoving: 1.05, sheen: 0.14, sweep: 1.3, response: 2.5 },
  tilt: { degrees: 6, foil: 0.8, range: 14, recenter: 0.008, smoothing: 0.3, deadband: 0.012 },
  stack: [
    { x: 0, y: 0, rotate: 0, scale: 1 },
    { x: 0, y: 9, rotate: 0, scale: 0.965 },
    { x: 0, y: 18, rotate: 0, scale: 0.93 },
  ],
  dim: [0, 0.3, 0.52],
} as const;
