import type { GameStatus } from './diary';
import type { ClubCycle, ProgressStatus } from './types';

const DAY = 86_400_000;
const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayDistance(date: Date, now = new Date()): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY);
}

function shortDay(value: string) {
  const date = new Date(value);
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}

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

export function projectedProgress(status: GameStatus | null | undefined): ProgressStatus | null {
  if (status === 'playing' || status === 'paused') return 'started';
  if (status === 'finished' || status === 'completed') return 'finished';
  return null;
}

export type CycleNextStep = 'start' | 'resume' | 'log' | 'rate' | 'done';

export function cycleNextStep(status: GameStatus | null, rated: boolean): CycleNextStep {
  if (status === 'playing') return 'log';
  if (status === 'paused') return 'resume';
  if (status === 'finished' || status === 'completed') return rated ? 'done' : 'rate';
  return 'start';
}

export const CLUB_PROGRESS_LABELS: Record<ProgressStatus, string> = {
  not_started: 'Não começou',
  started: 'Jogando',
  finished: 'Finalizou',
};

const GROUP_ORDER: readonly ProgressStatus[] = ['finished', 'started', 'not_started'];

export function progressGroupLabel(status: ProgressStatus, count: number): string {
  if (status === 'finished') return `${count} ${count === 1 ? 'finalizou' : 'finalizaram'}`;
  if (status === 'started') return `${count} jogando`;
  return `${count} ${count === 1 ? 'não começou' : 'não começaram'}`;
}

export function groupProgress<T extends { status: ProgressStatus }>(rows: readonly T[]): Array<{ status: ProgressStatus; rows: T[] }> {
  return GROUP_ORDER
    .map(status => ({ status, rows: rows.filter(row => row.status === status) }))
    .filter(group => group.rows.length > 0);
}

export function progressSummary(rows: ReadonlyArray<{ status: ProgressStatus }>): string {
  return groupProgress(rows)
    .filter(group => group.status !== 'not_started')
    .map(group => progressGroupLabel(group.status, group.rows.length))
    .join(' · ');
}
