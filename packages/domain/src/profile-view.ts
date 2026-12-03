import type { ProfileStats } from './diary';
import { profileNumberLabels } from './labels';

type VisibleProfileStats = Extract<ProfileStats, { visible: true }>;

export type ProfileNumber = 'logs' | 'followers' | 'following';

const PROFILE_NUMBERS: readonly ProfileNumber[] = ['logs', 'followers', 'following'];

const format = (count: number) => count.toLocaleString('pt-BR');

export function profileNumbers(stats: Pick<VisibleProfileStats, ProfileNumber>) {
  return PROFILE_NUMBERS.filter(key => stats[key] > 0).map(key => ({
    key,
    value: format(stats[key]),
    label: profileNumberLabels[key][stats[key] === 1 ? 'one' : 'many'],
  }));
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
