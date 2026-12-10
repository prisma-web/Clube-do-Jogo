import type { GameRegistros, RegistroForm } from '@clube-do-jogo/domain';
import { box } from '@/ui/overlayStore';

export interface RegistroGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year: number | null;
  platforms: string[] | null;
}

export function toRegistroGame(game: { id: string; title: string; image_url: string | null; release_year?: number | null; platforms?: string[] | null }): RegistroGame {
  return { id: game.id, title: game.title, image_url: game.image_url, release_year: game.release_year ?? null, platforms: game.platforms ?? null };
}

export interface RegistroDraft {
  game: RegistroGame;
  before: GameRegistros;
  form: RegistroForm;
  title: string;
  closing: boolean;
  favorite?: boolean;
  error?: string;
}

export type RegistroStep = { kind: 'pick' } | { kind: 'moment'; game: RegistroGame } | ({ kind: 'form' } & RegistroDraft);

export const registroSheet = box<{ open: boolean; step: RegistroStep; seq: number }>({ open: false, step: { kind: 'pick' }, seq: 0 });

export function openRegistroSheet(step: RegistroStep) {
  registroSheet.set({ open: true, step, seq: registroSheet.get().seq + 1 });
}

export function closeRegistroSheet() {
  const s = registroSheet.get();
  if (s.open) registroSheet.set({ ...s, open: false });
}
