import type { GameList } from '@clube-do-jogo/domain';

export const PROFILE_SECTIONS = { jogos: 'Últimos jogos', resenhas: 'Resenhas', listas: 'Listas públicas' } as const;

export type ProfileSection = keyof typeof PROFILE_SECTIONS;

export function parseProfileSection(value: unknown): ProfileSection {
  return value === 'resenhas' || value === 'listas' ? value : 'jogos';
}

export function publicLists<T extends Pick<GameList, 'visibility'>>(lists: readonly T[] | undefined): T[] {
  return lists?.filter(list => list.visibility === 'public') ?? [];
}
