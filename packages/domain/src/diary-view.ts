import { shiftDay } from './dates';
import { GAME_STATUSES, isUndated, type GameLog, type GameStatus } from './diary';
import { registroLabels } from './labels';

export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function parseDay(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function shiftPlayedDay(value: string, days: number, now = new Date()): string {
  const next = shiftDay(value, days);
  const today = todayISO(now);
  return next > today ? today : next;
}

export function compareEntries(
  a: Pick<GameLog, 'played_on' | 'created_at'>,
  b: Pick<GameLog, 'played_on' | 'created_at'>,
): number {
  return b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at);
}

export function upsertEntry<T extends Pick<GameLog, 'id' | 'played_on' | 'created_at'>>(entries: readonly T[], entry: T): T[] {
  return [...entries.filter(item => item.id !== entry.id), entry].sort(compareEntries);
}

export function logSetsStatus(
  log: Pick<GameLog, 'id' | 'played_on' | 'created_at' | 'status_after'>,
  others: ReadonlyArray<Pick<GameLog, 'id' | 'played_on' | 'created_at' | 'status_after'>>,
): boolean {
  if (!log.status_after) return false;
  return !others.some(other => other.id !== log.id && other.status_after && compareEntries(other, log) < 0);
}

export function suggestedLogStatus(current: GameStatus | null | undefined): GameStatus {
  return current && current !== 'want' ? current : 'playing';
}

export interface DiaryMonthGroup<T> {
  key: string;
  label: string;
  entries: T[];
}

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

export function groupEntriesByMonth<T extends Pick<GameLog, 'played_on'>>(entries: readonly T[]): DiaryMonthGroup<T>[] {
  const months: DiaryMonthGroup<T>[] = [];
  for (const entry of entries) {
    const key = entry.played_on.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else {
      const [year, month] = key.split('-').map(Number);
      months.push({ key, label: isUndated(entry) ? registroLabels.undated : `${MONTH_NAMES[(month || 1) - 1]} de ${year}`, entries: [entry] });
    }
  }
  return months;
}

export function shelvesByStatus<T extends { status: GameStatus | null }>(entries: readonly T[]): Record<GameStatus, T[]> {
  const shelves = Object.fromEntries(GAME_STATUSES.map(status => [status, [] as T[]])) as Record<GameStatus, T[]>;
  for (const entry of entries) if (entry.status) shelves[entry.status]?.push(entry);
  return shelves;
}

export function isFavoriteHidden(entry: { position: number | null; hidden?: boolean }): boolean {
  return Boolean(entry.hidden) && !entry.position;
}

export function sortFavorites<T extends { position: number | null; created_at: string; hidden?: boolean }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    if (a.position && b.position) return a.position - b.position;
    if (a.position) return -1;
    if (b.position) return 1;
    return Number(isFavoriteHidden(a)) - Number(isFavoriteHidden(b)) || b.created_at.localeCompare(a.created_at);
  });
}

export function countGames(count: number): string {
  return `${count} ${count === 1 ? 'jogo' : 'jogos'}`;
}

export function formatAgo(value: string, now = new Date()): string {
  const date = new Date(value);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0) return `há ${Math.floor(minutes / 60)} h`;
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  return `${date.getDate()} de ${MONTH_NAMES[date.getMonth()].slice(0, 3)}.`;
}
