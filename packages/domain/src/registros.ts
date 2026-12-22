import { dayKey, formatMonth, lastDayOfMonth, shiftDay } from './dates';
import { GAME_STATUS_LABELS, isUndated, UNDATED_DAY, type DatePrecision, type DiaryVisibility, type GameLog, type GameStatus } from './diary';
import { countGames, gameActionLabels, registroLabels } from './labels';
import type { LocalNote, RatingDetails } from './types';

export interface PartialDate {
  date: string;
  precision: DatePrecision;
}

export type PlayedStatus = Exclude<GameStatus, 'want'>;
export type DateChoice = 'today' | 'yesterday' | 'day' | 'month' | 'year' | 'none';
export type InstantActionId = 'start' | 'replay' | 'restart' | 'pause' | 'resume';
export type FormActionId = 'add' | 'finish' | 'complete' | 'drop' | 'rate';
export type GameActionId = InstantActionId | FormActionId;

export type GameAction = { label: string; primary: boolean } & (
  | { id: InstantActionId; opensForm: false }
  | { id: FormActionId; opensForm: true }
);

export interface GameRegistros {
  status: GameStatus | null;
  registros: GameLog[];
}

export interface RegistroForm {
  id: string;
  isNew: boolean;
  expectedStatus: GameStatus | null;
  status: PlayedStatus | null;
  start: PartialDate | null;
  end: PartialDate | null;
  rating: number | null;
  ratingDetails: RatingDetails | null;
  review: string;
  spoiler: boolean;
  platform: string | null;
  visibility: DiaryVisibility;
}

export type RegistroChange = { id: string } & Partial<Pick<GameLog,
  'played_on' | 'started_on' | 'started_precision' | 'ended_precision' | 'rating' | 'rating_details' | 'review' | 'spoiler' | 'platform' | 'visibility'
>> & { status_after?: PlayedStatus };

const ACTIONS: Readonly<Record<GameStatus, readonly GameActionId[]>> = {
  want: ['add', 'start'],
  playing: ['drop', 'pause', 'finish'],
  paused: ['drop', 'finish', 'resume'],
  finished: ['complete', 'replay'],
  completed: ['replay'],
  abandoned: ['restart', 'resume'],
};

const isInstant = (id: GameActionId): id is InstantActionId => ['start', 'replay', 'restart', 'pause', 'resume'].includes(id);

export function gameActions(status: GameStatus | null | undefined, latest?: Pick<GameLog, 'rating'> | null): GameAction[] {
  const ids = [...ACTIONS[status ?? 'want']];
  if ((status === 'finished' || status === 'completed') && !latest?.rating) ids.push('rate');
  return ids.map((id, place) => {
    const shown = { label: gameActionLabels[id], primary: place === ids.length - 1 };
    return isInstant(id) ? { ...shown, id, opensForm: false } : { ...shown, id, opensForm: true };
  });
}

export interface StatusChoice {
  status: PlayedStatus;
  label: string;
  selected: boolean;
  action: GameAction | null;
}

const STATUS_CHOICES: ReadonlyArray<{ status: PlayedStatus; label: string; reachedBy: readonly GameActionId[] }> = [
  { status: 'playing', label: GAME_STATUS_LABELS.playing, reachedBy: ['resume', 'replay'] },
  { status: 'finished', label: gameActionLabels.finish, reachedBy: ['finish'] },
  { status: 'paused', label: gameActionLabels.pause, reachedBy: ['pause'] },
  { status: 'abandoned', label: gameActionLabels.drop, reachedBy: ['drop'] },
];

export function statusChoices(status: PlayedStatus, latest?: Pick<GameLog, 'rating'> | null): { choices: StatusChoice[]; others: GameAction[] } {
  const actions = gameActions(status, latest);
  const taken = new Set<GameActionId>();
  const choices = STATUS_CHOICES.map(choice => {
    const completed = choice.status === 'finished' && status === 'completed';
    const selected = completed || choice.status === status;
    const action = selected ? null : actions.find(({ id }) => choice.reachedBy.includes(id)) ?? null;
    if (action) taken.add(action.id);
    return { status: choice.status, label: completed ? gameActionLabels.complete : choice.label, selected, action };
  });
  return { choices, others: actions.filter(({ id }) => !taken.has(id)) };
}

export function canWant(status: GameStatus | null | undefined): boolean {
  return !status || status === 'want';
}

export function isOpenRegistro(registro: Pick<GameLog, 'status_after'>): boolean {
  return registro.status_after === 'playing' || registro.status_after === 'paused';
}

type Dated = Pick<GameLog, 'played_on' | 'status_after' | 'started_on' | 'started_precision' | 'ended_precision'>;

export function registroStart(registro: Dated): PartialDate | null {
  return registro.started_on ? { date: registro.started_on, precision: registro.started_precision ?? 'day' } : null;
}

export function registroEnd(registro: Dated): PartialDate | null {
  if (isOpenRegistro(registro) || isUndated(registro) || registro.ended_precision === null) return null;
  return { date: registro.played_on, precision: registro.ended_precision ?? 'day' };
}

type Ordered = Pick<GameLog, 'id' | 'played_on' | 'created_at' | 'status_after'>;

export function sortRegistros<T extends Ordered>(registros: readonly T[]): T[] {
  return [...registros].sort((a, b) =>
    Number(isOpenRegistro(b)) - Number(isOpenRegistro(a))
    || b.played_on.localeCompare(a.played_on)
    || b.created_at.localeCompare(a.created_at)
    || a.id.localeCompare(b.id));
}

export function latestRegistro<T extends Ordered>(registros: readonly T[]): T | null {
  return sortRegistros(registros.filter(registro => registro.status_after))[0] ?? null;
}

export function currentRating(registros: readonly (Ordered & Pick<GameLog, 'rating'>)[]): number | null {
  return sortRegistros(registros.filter(registro => registro.rating))[0]?.rating ?? null;
}

export function instantChange(
  action: InstantActionId,
  { latest, newId, today }: { latest: GameLog | null; newId: string; today: string },
): RegistroChange {
  if (latest && action === 'pause') return { id: latest.id, status_after: 'paused' };
  if (latest && action === 'resume') return { id: latest.id, status_after: 'playing' };
  return { id: newId, status_after: action === 'pause' ? 'paused' : 'playing', started_on: today, started_precision: 'day' };
}

export function applyChange(
  registros: readonly GameLog[],
  change: RegistroChange,
  { userId, gameId, visibility, now }: { userId: string; gameId: string; visibility: DiaryVisibility; now: string },
): GameRegistros {
  const saved = registros.find(({ id }) => id === change.id) ?? {
    user_id: userId, game_id: gameId, status_after: null, rating: null, liked: false, review: null, spoiler: false, platform: null,
    replay: false, visibility, played_on: UNDATED_DAY, ended_precision: null, created_at: now,
  };
  const next: GameLog = { ...saved, ...change, updated_at: now };
  if (isOpenRegistro(next)) next.ended_precision = null;
  if (next.ended_precision === null) next.played_on = next.started_on ?? (isOpenRegistro(next) ? dayKey(now) : UNDATED_DAY);
  else if (startsAfterEnd(registroStart(next), registroEnd(next))) Object.assign(next, { started_on: null, started_precision: null });
  const all = sortRegistros([...registros.filter(({ id }) => id !== change.id), next]);
  return { status: latestRegistro(all)?.status_after ?? null, registros: all };
}

export function editForm(registro: GameLog): RegistroForm {
  return {
    id: registro.id,
    isNew: false,
    expectedStatus: registro.status_after,
    status: registro.status_after === 'want' ? null : registro.status_after,
    start: registroStart(registro),
    end: registroEnd(registro),
    rating: registro.rating,
    ratingDetails: registro.rating_details ?? null,
    review: registro.review ?? '',
    spoiler: registro.spoiler,
    platform: registro.platform,
    visibility: registro.visibility,
  };
}

export function actionForm(
  action: FormActionId,
  { latest, newId, today, visibility }: { latest: GameLog | null; newId: string; today: string; visibility: DiaryVisibility },
): RegistroForm {
  const form: RegistroForm = latest && action !== 'add'
    ? { ...editForm(latest), visibility: latest.implied ? visibility : latest.visibility }
    : { id: newId, isNew: true, expectedStatus: null, status: action === 'rate' ? null : 'finished', start: null, end: null, rating: null, ratingDetails: null, review: '', spoiler: false, platform: null, visibility };
  if (action === 'add' || action === 'rate') return form;
  return {
    ...form,
    status: action === 'drop' ? 'abandoned' : action === 'complete' ? 'completed' : 'finished',
    end: latest && !isOpenRegistro(latest) ? form.end : { date: today, precision: 'day' },
  };
}

export function formChange(form: RegistroForm): RegistroChange {
  return {
    id: form.id,
    ...(form.status ? { status_after: form.status } : {}),
    started_on: form.start && firstDay(form.start),
    started_precision: form.start?.precision ?? null,
    ...(form.end ? { played_on: firstDay(form.end) } : {}),
    ended_precision: form.end?.precision ?? null,
    rating: form.rating,
    rating_details: form.ratingDetails,
    review: form.review.trim() || null,
    spoiler: form.spoiler,
    platform: form.platform,
    visibility: form.visibility,
  };
}

export function choosesResult({ status }: Pick<RegistroForm, 'status'>): boolean {
  return !status || status === 'finished' || status === 'completed';
}

function lastDay({ date, precision }: PartialDate): string {
  if (precision === 'day') return date;
  return precision === 'month' ? lastDayOfMonth(date.slice(0, 7)) : `${date.slice(0, 4)}-12-31`;
}

function firstDay({ date, precision }: PartialDate): string {
  if (precision === 'day') return date;
  return precision === 'month' ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
}

function startsAfterEnd(start: PartialDate | null, end: PartialDate | null): boolean {
  return Boolean(start && end) && firstDay(start!) > lastDay(end!);
}

export function startLostNotice({ start, end }: Pick<RegistroForm, 'start' | 'end'>, today: string): string | null {
  if (!start || !startsAfterEnd(start, end)) return null;
  return `O começo estava em ${formatPartialDate(start, today)}. Como terminou antes, ele fica sem data.`;
}

export function dateChoice(date: PartialDate | null, today: string): DateChoice {
  if (!date) return 'none';
  if (date.precision !== 'day') return date.precision;
  return date.date === today ? 'today' : date.date === shiftDay(today, -1) ? 'yesterday' : 'day';
}

export function chooseDate(choice: DateChoice, previous: PartialDate | null, today: string): PartialDate | null {
  switch (choice) {
    case 'none': return null;
    case 'today': return { date: today, precision: 'day' };
    case 'yesterday': return { date: shiftDay(today, -1), precision: 'day' };
    default: return { date: previous?.date ?? today, precision: choice };
  }
}

function write({ date, precision }: PartialDate, withYear: boolean): string {
  if (precision === 'year') return date.slice(0, 4);
  const month = formatMonth(date.slice(0, 7), { includeYear: withYear, capitalize: false });
  return precision === 'month' ? month : `${Number(date.slice(8))} de ${month}`;
}

export function formatPartialDate(date: PartialDate, today: string): string {
  return write(date, date.precision === 'month' || date.date.slice(0, 4) !== today.slice(0, 4));
}

function formatPeriod(start: PartialDate, end: PartialDate, today: string): string {
  if (lastDay(start) >= firstDay(end)) return formatPartialDate(end, today);
  if (start.date.slice(0, 4) !== end.date.slice(0, 4)) return `${write(start, true)} a ${write(end, true)}`;
  const sameMonth = start.date.slice(0, 7) === end.date.slice(0, 7);
  return `${sameMonth ? Number(start.date.slice(8)) : write(start, false)} a ${formatPartialDate(end, today)}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function registroDateLabel(registro: Dated, today: string): string {
  const start = registroStart(registro);
  const end = registroEnd(registro);
  if (start && end) return capitalize(formatPeriod(start, end, today));
  if (start) return `${isOpenRegistro(registro) ? 'Desde' : 'Começou em'} ${formatPartialDate(start, today)}`;
  return end ? capitalize(formatPartialDate(end, today)) : registroLabels.undated;
}

export interface NoteSeparator {
  kind: 'separator';
  id: string;
  edge: 'start' | 'end';
  label: string;
  date: PartialDate;
  rating: number | null;
  registroId: string;
}

const ENDINGS: Partial<Record<GameStatus, string>> = { finished: 'Terminou', completed: 'Fez 100%', abandoned: 'Largou' };

export function noteSeparators(registros: readonly GameLog[]): NoteSeparator[] {
  return sortRegistros(registros).reverse().flatMap((registro, place) => {
    const start = registroStart(registro);
    const end = registroEnd(registro);
    const ending = registro.status_after && ENDINGS[registro.status_after];
    const separator = (edge: 'start' | 'end', label: string, date: PartialDate): NoteSeparator =>
      ({ kind: 'separator', id: `${registro.id}:${edge}`, edge, label, date, rating: edge === 'end' ? registro.rating : null, registroId: registro.id });
    return [
      ...(start ? [separator('start', place ? 'Começou de novo' : 'Começou', start)] : []),
      ...(end && ending ? [separator('end', ending, end)] : []),
    ];
  });
}

type Note = Pick<LocalNote, 'id' | 'createdAt'>;
export type NoteTimelineItem<T extends Note> = NoteSeparator | { kind: 'note'; id: string; note: T };

export function notesTimeline<T extends Note>(notes: readonly T[], registros: readonly GameLog[]): NoteTimelineItem<T>[] {
  let last = { day: '', order: 0 };
  const placed: Array<{ day: string; order: number; at: string; item: NoteTimelineItem<T> }> = [
    ...noteSeparators(registros).map(item => {
      const day = item.edge === 'start' ? firstDay(item.date) : lastDay(item.date);
      const order = item.edge === 'start' ? 0 : 2;
      last = { day, order: day === last.day && order <= last.order ? last.order + 1 : order };
      return { ...last, at: '', item };
    }),
    ...notes.map(note => ({ day: dayKey(note.createdAt), order: 1, at: note.createdAt, item: { kind: 'note' as const, id: note.id, note } })),
  ];
  return placed.sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order || a.at.localeCompare(b.at)).map(({ item }) => item);
}

export function notesOfRegistro<T extends Note>(notes: readonly T[], registro: GameLog, registros: readonly GameLog[]): T[] {
  const start = registroStart(registro);
  const end = registroEnd(registro);
  if (!start && !end && !isOpenRegistro(registro)) return [];
  const before = sortRegistros(registros.filter(other => other.id !== registro.id && !isOpenRegistro(other) && other.played_on < registro.played_on))[0];
  const previousEnd = before && registroEnd(before);
  const from = start ? firstDay(start) : previousEnd ? shiftDay(lastDay(previousEnd), 1) : '';
  const until = end ? lastDay(end) : '9999';
  return notes.filter(note => dayKey(note.createdAt) >= from && dayKey(note.createdAt) <= until);
}

export function activityGroupLabel({ count }: { count: number }): string {
  return `registrou ${countGames(count)}`;
}

export type ShelfMove =
  | { kind: 'already-played' }
  | { kind: 'want' }
  | { kind: 'act'; action: 'start' | 'resume' | 'pause'; status?: 'paused' }
  | { kind: 'form'; form: RegistroForm };

export function shelfMove(target: GameStatus, before: GameRegistros, context: { newId: string; today: string; visibility: DiaryVisibility }): ShelfMove {
  const latest = latestRegistro(before.registros);
  if (target === 'want') return canWant(before.status) ? { kind: 'want' } : { kind: 'already-played' };
  if (target === 'playing' || target === 'paused') {
    const continues = !!latest && (isOpenRegistro(latest) || latest.status_after === 'abandoned');
    const action = continues ? (target === 'playing' ? 'resume' : 'pause') : 'start';
    return target === 'paused' ? { kind: 'act', action, status: 'paused' } : { kind: 'act', action };
  }
  return { kind: 'form', form: { ...actionForm(latest ? 'finish' : 'add', { latest, ...context }), status: target } };
}

export function alreadyPlayedLabel(title: string): string {
  return `Você já jogou ${title}`;
}
