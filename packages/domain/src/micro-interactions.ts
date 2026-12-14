import type { GameStatus } from './diary';
import type { HapticKind } from './motion-feedback';
import type { RegistroForm } from './registros';

export const SAVE_POINT_MS = 720;
export const SAVE_POINT_REDUCED_MS = 360;
export const SAVE_POINT_IMPACT_MS = 110;
export const SAVE_POINT_SPARKS: readonly { left: number; top: number; x: number; y: number; size: number }[] = [
  { left: 4, top: 10, x: -24, y: -18, size: 7 },
  { left: 28, top: 0, x: -10, y: -24, size: 5 },
  { left: 68, top: 0, x: 12, y: -22, size: 8 },
  { left: 96, top: 12, x: 26, y: -16, size: 5 },
  { left: 96, top: 88, x: 22, y: 18, size: 7 },
  { left: 64, top: 100, x: 8, y: 24, size: 5 },
  { left: 32, top: 100, x: -14, y: 22, size: 8 },
  { left: 4, top: 86, x: -26, y: 14, size: 5 },
];

export const UNDO_TOAST_SPRING = { duration: 340, dampingRatio: 0.68 } as const;
export const UNDO_TOAST_TRAVEL = 34;

export const QUEST_HOP = { height: 7, upMs: 140, downMs: 260 } as const;

export function unreadIncreased(previous: number | null, next: number | null): boolean {
  return previous !== null && next !== null && next > previous;
}

export const ACHIEVEMENT_TOAST_MS = 6000;
export const ACHIEVEMENT_BEATS: readonly { kind: HapticKind; at: number }[] = [
  { kind: 'light', at: 0 },
  { kind: 'done', at: 130 },
];

export type Achievement = 'played' | 'club';

const concluded = (status: GameStatus | null | undefined) => status === 'finished' || status === 'completed';

export function achievementCandidate(form: Pick<RegistroForm, 'isNew' | 'status' | 'expectedStatus'>): 'played' | 'finished' | null {
  if (!concluded(form.status)) return null;
  if (form.isNew && !form.expectedStatus) return 'played';
  return concluded(form.expectedStatus) ? null : 'finished';
}

export function achievementOf(candidate: 'played' | 'finished', isClubGame: boolean): Achievement | null {
  if (isClubGame) return 'club';
  return candidate === 'played' ? 'played' : null;
}
