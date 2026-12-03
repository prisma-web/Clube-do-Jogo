import type { ProfileStats } from './diary';
import { profileNumberLabels, profileTabLabels } from './labels';

type VisibleProfileStats = Extract<ProfileStats, { visible: true }>;

export type ProfileTab = 'diario' | 'jogos' | 'listas';
export type ProfileNumber = 'logs' | 'followers' | 'following';

export const PROFILE_TABS: readonly ProfileTab[] = ['diario', 'jogos', 'listas'];
export const PROFILE_SHELF_PREVIEW = 9;

const PROFILE_NUMBERS: readonly ProfileNumber[] = ['logs', 'followers', 'following'];

const format = (count: number) => count.toLocaleString('pt-BR');

export function profileTabs({ own, diary, games, lists }: { own: boolean; diary: boolean; games: boolean; lists: boolean }) {
  const shown: Record<ProfileTab, boolean> = { diario: diary, jogos: own || games, listas: diary && (own || lists) };
  return PROFILE_TABS.filter(tab => shown[tab]).map(value => ({ value, label: profileTabLabels[value] }));
}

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
