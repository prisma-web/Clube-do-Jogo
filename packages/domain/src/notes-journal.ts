import { formatLocalClock } from './dates';
import { dayKey, formatDayHeading } from './when';
import { notesTimeline, type NoteSeparator } from './registros';
import type { GameLog } from './diary';
import { noteImageSource, type NoteImageFields } from './note-image';

export const NOTE_BODY_MAX_LENGTH = 10_000;
export const NOTE_BODY_COUNTER_FROM = NOTE_BODY_MAX_LENGTH - 1000;
export const NOTE_DELETE_UNDO_MS = 6000;

export const NOTE_THUMB_MIN_RATIO = 0.6;
export const NOTE_THUMB_MAX_RATIO = 1.8;
export const NOTE_THUMB_FALLBACK_RATIO = 4 / 3;

export interface NoteCyclePeriod {
  clubId: string;
  clubName: string;
  month: string;
  startedAt: string;
  endedAt: string | null;
}

export interface CyclePeriodRow {
  month: string;
  status: string;
  started_at: string;
  ends_at: string | null;
  closed_at: string | null;
}

export interface TimelineNote {
  id: string;
  createdAt: string;
}

export interface TimelineDay<T> {
  kind: 'day';
  key: string;
  date: string;
  notes: T[];
}

export interface TimelineSegment<T> {
  key: string;
  label: string | null;
  entries: Array<TimelineDay<T> | NoteSeparator>;
}

const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function cyclePeriodOf(club: { id: string; name: string }, cycle: CyclePeriodRow): NoteCyclePeriod {
  return {
    clubId: club.id,
    clubName: club.name,
    month: cycle.month,
    startedAt: cycle.started_at,
    endedAt: cycle.status === 'active' ? null : cycle.closed_at || cycle.ends_at || cycle.started_at,
  };
}

export function shortCycleMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const name = monthNames[(monthNumber || 0) - 1];
  return name && year ? `${name} ${year}` : month;
}

function joinNames(names: string[]) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
}

function periodsAt(time: number, periods: readonly NoteCyclePeriod[]) {
  return periods
    .filter(period => {
      const start = Date.parse(period.startedAt);
      const end = period.endedAt ? Date.parse(period.endedAt) : Infinity;
      return Number.isFinite(start) && time >= start && time < end;
    })
    .sort((a, b) => a.clubName.localeCompare(b.clubName, 'pt-BR') || a.month.localeCompare(b.month));
}

export function periodLabel(periods: readonly NoteCyclePeriod[]): string {
  const months = [...new Set(periods.map(period => shortCycleMonth(period.month)))];
  const clubs = [...new Set(periods.map(period => period.clubName))];
  return `Durante o ciclo de ${joinNames(clubs)} · ${months.join(' e ')}`;
}

export function buildTimeline<T extends TimelineNote>(
  notes: readonly T[],
  periods: readonly NoteCyclePeriod[],
  registros: readonly GameLog[] = [],
): TimelineSegment<T>[] {
  const segments: TimelineSegment<T>[] = [];
  const keyOf = (inside: readonly NoteCyclePeriod[]) => inside.map(period => `${period.clubId}:${period.month}`).join('|');
  const items = notesTimeline(notes, registros).map(item => {
    const inside = periodsAt(Date.parse(item.kind === 'note' ? item.note.createdAt : `${item.date.date}T12:00`), periods);
    return { item, inside, key: keyOf(inside) };
  });
  const noted = new Set(items.filter(({ item }) => item.kind === 'note').map(({ key }) => key));
  for (const { item, inside, key } of items) {
    const periodKey = noted.has(key) ? key : '';
    let segment = segments.at(-1);
    if (!segment || segment.key.split('#')[0] !== periodKey) {
      segment = { key: `${periodKey}#${segments.length}`, label: periodKey ? periodLabel(inside) : null, entries: [] };
      segments.push(segment);
    }
    if (item.kind === 'separator') {
      segment.entries.push(item);
      continue;
    }
    const day = dayKey(item.note.createdAt);
    const last = segment.entries.at(-1);
    if (last?.kind === 'day' && last.key === day) last.notes.push(item.note);
    else segment.entries.push({ kind: 'day', key: day, date: item.note.createdAt, notes: [item.note] });
  }
  return segments;
}

export function noteThumbRatio(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return NOTE_THUMB_FALLBACK_RATIO;
  return Math.min(NOTE_THUMB_MAX_RATIO, Math.max(NOTE_THUMB_MIN_RATIO, width / height));
}

export interface NoteWithImage extends NoteImageFields {
  id: string;
  createdAt: string;
}

export interface NoteImages {
  images: string[];
  noteIds: string[];
  indexOf: (noteId: string) => number;
}

export function noteImages(notes: readonly NoteWithImage[], urls?: ReadonlyMap<string, string>): NoteImages {
  const ordered = [...notes]
    .flatMap(note => {
      const image = noteImageSource(note, urls);
      return image ? [{ id: note.id, createdAt: note.createdAt, image }] : [];
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const images = ordered.map(note => note.image);
  const noteIds = ordered.map(note => note.id);
  const positions = new Map(noteIds.map((id, index) => [id, index]));
  return { images, noteIds, indexOf: noteId => positions.get(noteId) ?? -1 };
}

export function noteImageCaption(createdAt: string, now = new Date()): string {
  const day = formatDayHeading(createdAt, now);
  const lead = day === 'Hoje' || day === 'Ontem' ? day.toLowerCase() : day;
  return `Na anotação de ${lead}, ${formatLocalClock(createdAt)}`;
}

export function noteSceneReference(scene: number): string {
  return `Sobre a cena ${scene} da galeria: `;
}

export function withSceneReference(body: string, scene: number): string {
  const reference = noteSceneReference(scene);
  return body.startsWith(reference) ? body : reference + body;
}
