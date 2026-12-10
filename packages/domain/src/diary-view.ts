import { GAME_STATUSES, isUndated, type GameLog, type GameStatus, type LogActivity } from './diary';
import { registroLabels } from './labels';
import { registroEnd, registroStart } from './registros';

export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function parseDay(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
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

export interface DiaryMonthGroup<T> {
  key: string;
  label: string;
  entries: T[];
}

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

type MonthEntry = Pick<GameLog, 'played_on'> & Partial<Pick<GameLog, 'started_precision' | 'ended_precision'>>;

function monthKey(entry: MonthEntry): string {
  const precision = entry.ended_precision === null ? entry.started_precision : entry.ended_precision;
  return entry.played_on.slice(0, precision === 'year' && !isUndated(entry) ? 4 : 7);
}

export function groupEntriesByMonth<T extends MonthEntry>(entries: readonly T[]): DiaryMonthGroup<T>[] {
  const months = new Map<string, DiaryMonthGroup<T>>();
  for (const entry of entries) {
    const key = monthKey(entry);
    const known = months.get(key);
    if (known) known.entries.push(entry);
    else {
      const [year, month] = key.split('-');
      const label = isUndated(entry) ? registroLabels.undated : month ? `${MONTH_NAMES[Number(month) - 1]} de ${year}` : year;
      months.set(key, { key, label, entries: [entry] });
    }
  }
  return [...months.values()];
}

export function shelvesByStatus<T extends { status: GameStatus | null }>(entries: readonly T[]): Record<GameStatus, T[]> {
  const shelves = Object.fromEntries(GAME_STATUSES.map(status => [status, [] as T[]])) as Record<GameStatus, T[]>;
  for (const entry of entries) if (entry.status) shelves[entry.status]?.push(entry);
  return shelves;
}

export function isFavoriteHidden(entry: { position: number | null; hidden?: boolean }): boolean {
  return Boolean(entry.hidden) && !entry.position;
}

export function arrangeFavoriteEntries<T extends { position: number | null; hidden?: boolean }>(entries: readonly T[]): T[] {
  let place = 0;
  return entries.map((entry) => ({ ...entry, position: entry.hidden ? null : ++place }));
}

export interface FavoriteChanges {
  added: string[];
  removed: string[];
  shown: string[];
  hidden: string[];
}

export function favoriteChanges<T extends { game: { id: string }; hidden?: boolean }>(previous: readonly T[], next: readonly T[]): FavoriteChanges {
  const ids = (entries: readonly T[]) => entries.map((entry) => entry.game.id);
  const before = new Set(ids(previous));
  const after = new Set(ids(next));
  return {
    added: ids(next).filter((id) => !before.has(id)),
    removed: ids(previous).filter((id) => !after.has(id)),
    shown: ids(next.filter((entry) => !entry.hidden)),
    hidden: ids(next.filter((entry) => entry.hidden)),
  };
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

export interface ProfileAudience {
  follower: boolean;
}

const shortMonthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const shortDayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

export function formatShortDay(value: string): string {
  return shortDayFormat.format(parseDay(value));
}

export function formatRegistroDay(registro: GameLog | LogActivity['log']): string {
  const date = registroEnd(registro) ?? registroStart(registro);
  if (!date) return registroLabels.undated;
  if (date.precision === 'year') return date.date.slice(0, 4);
  const otherYear = date.date.slice(0, 4) !== todayISO().slice(0, 4);
  return date.precision === 'month' || otherYear
    ? shortMonthFormat.format(parseDay(date.date)).replace(' de ', ' ')
    : formatShortDay(date.date);
}

export function dayParts(registro: GameLog): { day: string; weekday: string } {
  const date = registroEnd(registro) ?? registroStart(registro);
  if (date?.precision !== 'day') return { day: '–', weekday: '' };
  const day = parseDay(date.date);
  return { day: String(day.getDate()), weekday: weekdayFormat.format(day).replace('.', '') };
}

export function audienceCode(audience: ProfileAudience): string {
  return audience.follower ? 'seguidor' : 'publico';
}

export function listPath(listId: string): string {
  return `/listas/${listId}`;
}
