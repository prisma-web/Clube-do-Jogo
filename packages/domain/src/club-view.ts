import { formatMonth, formatShortDate, SHORT_MONTHS } from './dates';
import type { GameStatus } from './diary';
import type { ClubCycle, ProgressStatus } from './types';

const DAY = 86_400_000;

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

export const CLUB_PROGRESS_EMPTY = 'Ninguém começou ainda';

export function progressRank(status: ProgressStatus): number {
  return GROUP_ORDER.indexOf(status);
}

export function progressCounts(rows: ReadonlyArray<{ status: ProgressStatus }>): { finished: number; playing: number } {
  return {
    finished: rows.filter(row => row.status === 'finished').length,
    playing: rows.filter(row => row.status === 'started').length,
  };
}

export function progressCountItems(finished: number, playing: number): Array<{ value: number; label: string }> | null {
  if (!finished && !playing) return null;
  return [
    { value: finished, label: finished === 1 ? 'finalizou' : 'finalizaram' },
    { value: playing, label: 'jogando' },
  ];
}

export function clubProgressAccessibleLabel(rows: ReadonlyArray<{ status: ProgressStatus; profile: { name: string | null } }>): string {
  return `Progresso do clube: ${rows
    .map(row => `${row.profile.name || 'Membro'}, ${CLUB_PROGRESS_LABELS[row.status].toLowerCase()}`)
    .join('; ')}`;
}

export interface ProgressSentencePart {
  text: string;
  name?: true;
}

const COUNT_WORDS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'];

function countWord(count: number): string {
  return COUNT_WORDS[count] ?? String(count);
}

export function clubProgressSentence(
  rows: ReadonlyArray<{ user_id: string; status: ProgressStatus; profile: { name: string | null } }>,
  viewerId?: string | null,
): ProgressSentencePart[] {
  if (!rows.length) return [];
  const fullName = (row: (typeof rows)[number]) => row.profile.name?.trim() || 'Membro';
  const firstName = (row: (typeof rows)[number]) => fullName(row).split(/\s+/)[0];
  const called = (row: (typeof rows)[number]): ProgressSentencePart => {
    if (row.user_id === viewerId) return { text: 'Você', name: true };
    const shared = rows.some(other => other.user_id !== row.user_id && firstName(other) === firstName(row));
    return { text: shared ? fullName(row) : firstName(row), name: true };
  };
  const say = (status: ProgressStatus, one: string, many: string): ProgressSentencePart[] => {
    const people = rows
      .filter(row => row.status === status)
      .sort((left, right) => Number(right.user_id === viewerId) - Number(left.user_id === viewerId));
    if (!people.length) return [];
    if (people.length === rows.length && people.length > 2) return [{ text: `Todo mundo ${one}` }];
    const othersFinished = status === 'started' && rows.every(row => row.status !== 'not_started');
    if (othersFinished && people.length > 2) return [{ text: `Os outros ${countWord(people.length)} ${many}` }];
    if (people.length === 1) return [called(people[0]), { text: ` ${one}` }];
    if (people.length === 2) return [called(people[0]), { text: ' e ' }, called(people[1]), { text: ` ${many}` }];
    return [called(people[0]), { text: ` e mais ${countWord(people.length - 1)} ${many}` }];
  };
  const finished = say('finished', 'já terminou.', 'já terminaram.');
  const playing = say('started', 'está jogando.', 'estão jogando.');
  if (!finished.length && !playing.length) return [{ text: `${CLUB_PROGRESS_EMPTY}.` }];
  return finished.length && playing.length ? [...finished, { text: ' ' }, ...playing] : [...finished, ...playing];
}

export function withProjectedProgress<T extends { user_id: string; status: ProgressStatus }>(
  rows: readonly T[],
  userId: string | null | undefined,
  mine: ProgressStatus | null,
): T[] {
  return mine ? rows.map(row => (row.user_id === userId ? { ...row, status: mine } : row)) : [...rows];
}

export const CLUB_REDO_WINDOW_MINUTES = 5;

export function canContinueUndoChain(undone: { previousUndoEventId?: string | null } | null | undefined): boolean {
  return Boolean(undone?.previousUndoEventId);
}

export function isRedoExpired(redoExpiresAt: string | null | undefined, now = Date.now()): boolean {
  const deadline = redoExpiresAt ? Date.parse(redoExpiresAt) : Number.NaN;
  return !Number.isFinite(deadline) || now >= deadline;
}

export function formatCycle(cycles: readonly ClubCycle[], key: string): string {
  const ordered = [...cycles].sort((a, b) => a.month.localeCompare(b.month));
  const index = ordered.findIndex(cycle => cycle.month === key);
  const cycle = ordered[index];
  return cycle?.id ? `Ciclo ${index + 1}${cycle.started_at ? ` · ${formatShortDate(cycle.started_at)}` : ''}` : formatMonth(key);
}
