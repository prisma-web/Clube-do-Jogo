import type { DiaryVisibility, ProfileStats } from './diary';
import { profileNumberLabels } from './labels';

type VisibleProfileStats = Extract<ProfileStats, { visible: true }>;

export type ProfileNumber = 'followers' | 'following';

const PROFILE_NUMBERS: readonly ProfileNumber[] = ['followers', 'following'];

const format = (count: number) => count.toLocaleString('pt-BR');

export function profileNumbers(stats: Pick<VisibleProfileStats, ProfileNumber>) {
  return PROFILE_NUMBERS.map(key => ({
    key,
    value: format(stats[key]),
    label: profileNumberLabels[key][stats[key] === 1 ? 'one' : 'many'],
  }));
}

export function profileHighlights(stats: Pick<VisibleProfileStats, 'finished' | 'average_rating'>) {
  return {
    finished: stats.finished > 0 ? { value: format(stats.finished), label: stats.finished === 1 ? 'jogo finalizado' : 'jogos finalizados' } : null,
    averageStars: stats.average_rating === null
      ? null
      : (stats.average_rating / 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
  };
}

type DiaryStats = Pick<VisibleProfileStats, 'games_this_year' | 'finished' | 'reviews'>;

export function profileDiaryNumbers(stats: DiaryStats, year: number) {
  const numbers: ReadonlyArray<[keyof DiaryStats, string, string]> = [
    ['games_this_year', `jogo em ${year}`, `jogos em ${year}`],
    ['finished', 'finalizado', 'finalizados'],
    ['reviews', 'resenha', 'resenhas'],
  ];
  return numbers
    .filter(([key]) => stats[key] > 0)
    .map(([key, one, many]) => ({ key, value: format(stats[key]), label: stats[key] === 1 ? one : many }));
}

export function profileDiarySummary(stats: DiaryStats, year: number): string {
  return profileDiaryNumbers(stats, year).map(({ value, label }) => `${value} ${label}`).join(' · ');
}

export type ProfileSubPage = 'seguidores' | 'seguindo' | 'diario' | 'resenhas' | 'listas';

export function profileSubPath(profileId: string, page: ProfileSubPage): string {
  return `/perfil/${encodeURIComponent(profileId)}/${page}`;
}

export const PROFILE_RECENT = { games: 10, reviews: 3, lists: 4 } as const;

export const profileSectionTitles = {
  games: 'Últimos jogos',
  reviews: 'Resenhas',
  lists: 'Listas',
  publicLists: 'Listas públicas',
} as const;

export function latestPerGame<T extends { game: { id: string } }>(entries: readonly T[]): T[] {
  const seen = new Set<string>();
  return entries.filter(entry => !seen.has(entry.game.id) && Boolean(seen.add(entry.game.id)));
}

export interface ProfileSection<T> {
  title: string;
  items: T[];
  more: boolean;
}

export interface ProfileSectionsView<E, L> {
  games: ProfileSection<E>;
  reviews: ProfileSection<E>;
  lists: ProfileSection<L>;
}

export function profileSections<E extends { game: { id: string }; review: string | null }, L extends { visibility: DiaryVisibility }>(
  entries: readonly E[],
  hasMore: boolean,
  lists: readonly L[],
): ProfileSectionsView<E, L> {
  const games = latestPerGame(entries);
  const reviews = entries.filter(entry => entry.review);
  return {
    games: {
      title: profileSectionTitles.games,
      items: games.slice(0, PROFILE_RECENT.games),
      more: hasMore || entries.length > Math.min(games.length, PROFILE_RECENT.games),
    },
    reviews: {
      title: profileSectionTitles.reviews,
      items: reviews.slice(0, PROFILE_RECENT.reviews),
      more: hasMore || reviews.length > PROFILE_RECENT.reviews,
    },
    lists: {
      title: lists.every(list => list.visibility === 'public') ? profileSectionTitles.publicLists : profileSectionTitles.lists,
      items: lists.slice(0, PROFILE_RECENT.lists),
      more: lists.length > PROFILE_RECENT.lists,
    },
  };
}
