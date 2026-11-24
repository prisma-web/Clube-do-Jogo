// Pure view helpers for the personal diary, shared by the web and the native app (docs/phase3-redesign.md).
import { GAME_STATUSES, type GameLog, type GameStatus } from './diary';

/** Today in the device's time zone, as YYYY-MM-DD (what `played_on` uses). */
export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** A `played_on` date as a local Date (a bare `new Date("2026-11-12")` is UTC and shifts the day). */
export function parseDay(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

/** `played_on` moved by whole days, never past today. */
export function shiftDay(value: string, days: number, now = new Date()): string {
  const date = parseDay(value);
  date.setDate(date.getDate() + days);
  const next = todayISO(date);
  const today = todayISO(now);
  return next > today ? today : next;
}

/** Diary order: day played, then when it was written, both newest first. */
export function compareEntries(
  a: Pick<GameLog, 'played_on' | 'created_at'>,
  b: Pick<GameLog, 'played_on' | 'created_at'>,
): number {
  return b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at);
}

/** Adds or replaces an entry, keeping diary order. */
export function upsertEntry<T extends Pick<GameLog, 'id' | 'played_on' | 'created_at'>>(entries: readonly T[], entry: T): T[] {
  return [...entries.filter(item => item.id !== entry.id), entry].sort(compareEntries);
}

/**
 * Whether a log with `status_after` would set the game's status: the database applies it unless a
 * later session of the same game already carries a status (trigger `apply_log_status`).
 */
export function logSetsStatus(
  log: Pick<GameLog, 'id' | 'played_on' | 'created_at' | 'status_after'>,
  others: ReadonlyArray<Pick<GameLog, 'id' | 'played_on' | 'created_at' | 'status_after'>>,
): boolean {
  if (!log.status_after) return false;
  return !others.some(other => other.id !== log.id && other.status_after && compareEntries(other, log) < 0);
}

/** The status a new session suggests: what the game already has, or "Jogando" for a new or wished game. */
export function suggestedLogStatus(current: GameStatus | null | undefined): GameStatus {
  return current && current !== 'want' ? current : 'playing';
}

export interface DiaryMonthGroup<T> {
  /** YYYY-MM */
  key: string;
  /** "novembro de 2026" */
  label: string;
  entries: T[];
}

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

/** Entries (already newest first) grouped by the month they were played in. */
export function groupEntriesByMonth<T extends Pick<GameLog, 'played_on'>>(entries: readonly T[]): DiaryMonthGroup<T>[] {
  const months: DiaryMonthGroup<T>[] = [];
  for (const entry of entries) {
    const key = entry.played_on.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else {
      const [year, month] = key.split('-').map(Number);
      months.push({ key, label: `${MONTH_NAMES[(month || 1) - 1]} de ${year}`, entries: [entry] });
    }
  }
  return months;
}

/** Shelves in the product's order, each with its games (in the order given). */
export function shelvesByStatus<T extends { status: GameStatus }>(entries: readonly T[]): Record<GameStatus, T[]> {
  const shelves = Object.fromEntries(GAME_STATUSES.map(status => [status, [] as T[]])) as Record<GameStatus, T[]>;
  for (const entry of entries) shelves[entry.status]?.push(entry);
  return shelves;
}

/** The profile highlights in order, then the other favorites (newest first). */
export function sortFavorites<T extends { position: number | null; created_at: string }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    if (a.position && b.position) return a.position - b.position;
    if (a.position) return -1;
    if (b.position) return 1;
    return b.created_at.localeCompare(a.created_at);
  });
}

/** "5 jogos" / "1 jogo" */
export function countGames(count: number): string {
  return `${count} ${count === 1 ? 'jogo' : 'jogos'}`;
}

/** When something was posted, for a feed: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", "12 de nov.". */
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
