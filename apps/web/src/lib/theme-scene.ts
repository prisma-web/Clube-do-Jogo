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
