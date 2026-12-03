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

export function profileDiarySummary(
  stats: Pick<VisibleProfileStats, 'games_this_year' | 'finished' | 'reviews'>,
  year: number,
): string {
  const parts: ReadonlyArray<[number, string, string]> = [
    [stats.games_this_year, `jogo em ${year}`, `jogos em ${year}`],
    [stats.finished, 'finalizado', 'finalizados'],
    [stats.reviews, 'resenha', 'resenhas'],
  ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${format(count)} ${count === 1 ? one : many}`)
    .join(' · ');
}
