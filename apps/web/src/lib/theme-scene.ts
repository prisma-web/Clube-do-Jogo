export type SceneMode = "live" | "still";

export interface SceneInputs {
  hidden: boolean;
  scrolling: boolean;
  scrollY: number;
  viewportHeight: number;
  reduceMotion: boolean;
  saveData: boolean;
}

export const SCROLL_SETTLE_MS = 400;
export const FOLD_FACTOR = 1.2;

export function sceneMode(inputs: SceneInputs): SceneMode {
  if (inputs.hidden || inputs.reduceMotion || inputs.saveData || inputs.scrolling) return "still";
  return inputs.scrollY > inputs.viewportHeight * FOLD_FACTOR ? "still" : "live";
}

export interface PassKeyframes {
  holdStart: number;
  holdEnd: number;
  from: number;
  to: number;
}

export function passOffset(progress: number, pass: PassKeyframes) {
  const p = Math.min(1, Math.max(0, progress));
  if (p <= pass.holdStart) return pass.from;
  if (p >= pass.holdEnd) return pass.to;
  return pass.from + ((p - pass.holdStart) / (pass.holdEnd - pass.holdStart)) * (pass.to - pass.from);
}

export interface BodyFrame {
  left: number;
  top: number;
  size: number;
  viewportWidth: number;
  viewportHeight: number;
}

export function bodyCoverage(frame: BodyFrame) {
  const visibleWidth = Math.max(0, Math.min(frame.left + frame.size, frame.viewportWidth) - Math.max(frame.left, 0));
  const visibleHeight = Math.max(0, Math.min(frame.top + frame.size, frame.viewportHeight) - Math.max(frame.top, 0));
  if (visibleWidth <= 2 || visibleHeight <= 2) return 0;
  return (visibleWidth * visibleHeight) / (frame.viewportWidth * frame.viewportHeight);
}

export function giantPresence(coverage: number) {
  return coverage > 0 ? Math.max(0.18, Math.min(1, coverage / 0.48)) : 0;
}

export function giantPass(viewportWidth: number, size: number): PassKeyframes {
  return { holdStart: 0.18, holdEnd: 0.73, from: 1.3 * viewportWidth, to: -0.45 * viewportWidth - 1.1 * size };
}
