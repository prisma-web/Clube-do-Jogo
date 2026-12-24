import { customGameLabels } from './labels';
import type { MediaImageRule } from './media-image';
import type { Game } from './types';

export interface CustomGameInput {
  title: string;
  year: number | null;
  platform: string | null;
  description: string | null;
  cover?: string | null;
}

export const CUSTOM_GAME_COVER_MAX = 190_000;
export const CUSTOM_GAME_COVER_ENCODINGS: Array<[number, number]> = [
  [720, 0.8],
  [600, 0.75],
  [480, 0.7],
  [360, 0.65],
];
export const CUSTOM_GAME_COVER_IMAGE: MediaImageRule = { maxBytes: 150_000, maxSide: 1280, encodings: CUSTOM_GAME_COVER_ENCODINGS };
export const CUSTOM_GAME_COVER_FRAME = { width: 300, height: 400 } as const;
export const CUSTOM_GAME_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const CUSTOM_GAME_LIMITS = { title: 120, platform: 60, description: 1000 } as const;
export const CUSTOM_GAME_YEARS = { min: 1950, max: 2100 } as const;

export const isCustomGame = (game: Pick<Game, 'custom_club_id'> | null | undefined) => Boolean(game?.custom_club_id);

export function canEditCustomGame(
  game: Pick<Game, 'custom_club_id' | 'merged_into' | 'created_by'> | null | undefined,
  club: { role: string } | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!game?.custom_club_id || game.merged_into || !club) return false;
  return game.created_by === userId || club.role === 'owner' || club.role === 'admin';
}

export function customGameFields(fields: { title: string; year: string; platform: string; description: string }): { input: Omit<CustomGameInput, 'cover'>; problem: null } | { input: null; problem: string } {
  const title = fields.title.trim();
  const year = fields.year.trim() ? Number(fields.year) : null;
  if (!title) return { input: null, problem: customGameLabels.nameRequired };
  if (year !== null && (!Number.isInteger(year) || year < CUSTOM_GAME_YEARS.min || year > CUSTOM_GAME_YEARS.max)) return { input: null, problem: customGameLabels.yearRange };
  return { input: { title, year, platform: fields.platform.trim() || null, description: fields.description.trim() || null }, problem: null };
}

export const customGameYearInput = (value: string) => value.replace(/\D/g, '').slice(0, 4);

export function customGameErrorMessage(error: unknown, fallback: string = customGameLabels.saveFailed) {
  const value = (error && typeof error === 'object' ? error : {}) as {
    message?: string;
    hint?: string;
    constraint?: string;
    details?: string;
  };
  const text = `${value.message || ''} ${value.details || ''}`;
  if (/games_custom_fields/.test(text)) return 'A capa ficou grande demais ou em formato inválido. Escolha outra imagem.';
  if (/custom_game_invalid|custom_game_in_use|custom_game_merged|rate_limited/.test(text) && value.hint) return value.hint;
  if (/club_member_required/.test(text)) return 'Você não participa deste clube.';
  if (/custom_game_edit_denied/.test(text)) return 'Só quem adicionou o jogo ou um administrador do clube pode alterá-lo.';
  if (/custom_game_not_found/.test(text)) return 'Este jogo não existe mais.';
  if (/custom_game_scope/.test(text)) return value.hint || 'Este jogo personalizado é de outro clube.';
  if (error instanceof Error && error.message && !/^[a-z_]+$/.test(error.message)) return error.message;
  return fallback;
}

export const matchesSearch = (game: Pick<Game, 'title'>, term: string) => game.title.toLocaleLowerCase('pt-BR').includes(term.toLocaleLowerCase('pt-BR'));

export function withCustomGames<T extends { id: string }>(custom: readonly T[], catalog: readonly T[]): T[] {
  const seen = new Set(custom.map((game) => game.id));
  return [...custom, ...catalog.filter((game) => !seen.has(game.id))];
}
