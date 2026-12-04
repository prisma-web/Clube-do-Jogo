import type { ProfileStats } from './diary';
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
