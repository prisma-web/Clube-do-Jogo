// Pure view helpers for the club page (docs/phase3-redesign.md › 4), shared by the web and the native app.
import type { GameStatus } from './diary';
import type { ClubCycle, ProgressStatus } from './types';

const DAY = 86_400_000;
const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole calendar days from `now` to `date` (negative when past). */
export function dayDistance(date: Date, now = new Date()): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY);
}

function shortDay(value: string) {
  const date = new Date(value);
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}

/** "Faltam 6 dias", "Termina amanhã", "Termina hoje"; for a closed cycle, its dates ("3 nov – 2 dez"). */
export function cycleTiming(
  cycle: Pick<ClubCycle, 'month' | 'started_at' | 'ends_at' | 'closed_at'>,
  past: boolean,
  now = new Date(),
): string | null {
  if (past) {
    const end = cycle.closed_at || cycle.ends_at;
    return cycle.started_at && end ? `${shortDay(cycle.started_at)} – ${shortDay(end)}` : null;
  }
  if (!cycle.ends_at) return cycle.started_at ? `Desde ${shortDay(cycle.started_at)}` : null;
  const days = dayDistance(new Date(cycle.ends_at), now);
  if (days > 1) return `Faltam ${days} dias`;
  if (days === 1) return 'Termina amanhã';
  if (days === 0) return 'Termina hoje';
  return 'Encerrando';
}

/** How a diary status shows in the club (the same mapping the database projection uses). */
export function projectedProgress(status: GameStatus | null | undefined): ProgressStatus | null {
  if (status === 'playing' || status === 'paused') return 'started';
  if (status === 'finished' || status === 'completed') return 'finished';
  return null;
}

/** Club progress words: the state of a member on the cycle's game. */
export const CLUB_PROGRESS_LABELS: Record<ProgressStatus, string> = {
  not_started: 'Não começou',
  started: 'Jogando',
  finished: 'Finalizou',
};

const GROUP_ORDER: readonly ProgressStatus[] = ['finished', 'started', 'not_started'];

/** "2 finalizaram", "3 jogando", "1 não começou". */
export function progressGroupLabel(status: ProgressStatus, count: number): string {
  if (status === 'finished') return `${count} ${count === 1 ? 'finalizou' : 'finalizaram'}`;
  if (status === 'started') return `${count} jogando`;
  return `${count} ${count === 1 ? 'não começou' : 'não começaram'}`;
}

/** Members grouped by where each one is (finished, playing, not started), empty groups left out. */
export function groupProgress<T extends { status: ProgressStatus }>(rows: readonly T[]): Array<{ status: ProgressStatus; rows: T[] }> {
  return GROUP_ORDER
    .map(status => ({ status, rows: rows.filter(row => row.status === status) }))
    .filter(group => group.rows.length > 0);
}

/** "1 finalizou · 5 jogando" (empty when nobody started). */
export function progressSummary(rows: ReadonlyArray<{ status: ProgressStatus }>): string {
  return groupProgress(rows)
    .filter(group => group.status !== 'not_started')
    .map(group => progressGroupLabel(group.status, group.rows.length))
    .join(' · ');
}
