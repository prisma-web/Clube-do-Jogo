import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLog } from './diary';
import { dayKey, formatDayHeading } from './when';
import {
  buildTimeline,
  cyclePeriodOf,
  noteImageCaption,
  noteImages,
  noteThumbRatio,
  periodLabel,
  shortCycleMonth,
  withSceneReference,
  type NoteCyclePeriod,
} from './notes-journal';

const note = (id: string, createdAt: string, imageDataUrl?: string) => ({ id, createdAt, imageDataUrl });
const period = (clubName: string, month: string, startedAt: string, endedAt: string | null): NoteCyclePeriod =>
  ({ clubId: clubName.toLowerCase(), clubName, month, startedAt, endedAt });
const registro = (id: string, fields: Partial<GameLog>): GameLog => ({
  id, user_id: 'u', game_id: 'g', played_on: '2026-12-01', status_after: 'finished', rating: 4, liked: false, review: null, spoiler: false, platform: null,
  replay: false, visibility: 'public', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', started_on: null, started_precision: null, ended_precision: 'day', ...fields,
});

test('cycle periods end at the close, the deadline or the start, and stay open while active', () => {
  const club = { id: 'c1', name: 'Clube' };
  const row = { month: '2026-11', started_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-30T00:00:00Z', closed_at: '2026-11-28T00:00:00Z' };
  assert.equal(cyclePeriodOf(club, { ...row, status: 'active' }).endedAt, null);
  assert.equal(cyclePeriodOf(club, { ...row, status: 'closed' }).endedAt, '2026-11-28T00:00:00Z');
  assert.equal(cyclePeriodOf(club, { ...row, status: 'closed', closed_at: null }).endedAt, '2026-11-30T00:00:00Z');
  assert.equal(cyclePeriodOf(club, { ...row, status: 'closed', closed_at: null, ends_at: null }).endedAt, '2026-11-01T00:00:00Z');
});

test('period labels name every club and month in pt-BR order', () => {
  assert.equal(shortCycleMonth('2026-12'), 'dez 2026');
  assert.equal(shortCycleMonth('bad'), 'bad');
  assert.equal(
    periodLabel([period('Zeta', '2026-11', '', null), period('Alfa', '2026-11', '', null), period('Beta', '2026-12', '', null)]),
    'Durante o ciclo de Zeta, Alfa e Beta · nov 2026 e dez 2026',
  );
});

test('timeline groups notes by cycle and by local day, with registros as separators', () => {
  const periods = [period('Clube', '2026-11', '2026-11-01T00:00:00', '2026-11-30T00:00:00')];
  const notes = [
    note('a', '2026-10-20T10:00:00'),
    note('b', '2026-11-05T10:00:00'),
    note('c', '2026-11-05T18:00:00'),
    note('d', '2026-11-07T09:00:00'),
  ];
  const segments = buildTimeline(notes, periods, [registro('r', { played_on: '2026-10-25', status_after: 'finished' })]);
  assert.deepEqual(segments.map(segment => segment.label), [null, 'Durante o ciclo de Clube · nov 2026']);
  const [before, during] = segments;
  assert.deepEqual(before.entries.map(entry => entry.kind), ['day', 'separator']);
  assert.deepEqual(
    during.entries.map(entry => (entry.kind === 'day' ? entry.notes.map(item => item.id) : entry.kind)),
    [['b', 'c'], ['d']],
  );
  assert.equal((during.entries[0] as { key: string }).key, dayKey('2026-11-05T10:00:00'));
});

test('a cycle with no notes does not open a segment for a lone registro', () => {
  const periods = [period('Clube', '2026-11', '2026-11-01T00:00:00', '2026-11-30T00:00:00')];
  const segments = buildTimeline([note('a', '2026-12-02T10:00:00')], periods, [registro('r', { played_on: '2026-11-10' })]);
  assert.deepEqual(segments.map(segment => segment.label), [null]);
});

test('note images run oldest first and point back at their notes', () => {
  const set = noteImages([note('b', '2026-11-02T00:00:00Z', 'data:b'), note('x', '2026-11-03T00:00:00Z'), note('a', '2026-11-01T00:00:00Z', 'data:a')]);
  assert.deepEqual(set.images, ['data:a', 'data:b']);
  assert.equal(set.indexOf('b'), 1);
  assert.equal(set.indexOf('x'), -1);
});

test('note images resolve private keys through the signed URLs and skip keys still unresolved', () => {
  const keyed = (id: string, createdAt: string, imageKey: string) => ({ id, createdAt, imageKey });
  const urls = new Map([['notes/u/a.webp', 'https://signed/a']]);
  const set = noteImages([keyed('a', '2026-11-01T00:00:00Z', 'notes/u/a.webp'), keyed('b', '2026-11-02T00:00:00Z', 'notes/u/b.webp'), note('c', '2026-11-03T00:00:00Z', 'data:c')], urls);
  assert.deepEqual(set.images, ['https://signed/a', 'data:c']);
  assert.equal(set.indexOf('b'), -1);
});

test('captions, headings and thumbs read like the web', () => {
  const now = new Date(2026, 11, 10, 15, 0);
  assert.equal(formatDayHeading(new Date(2026, 11, 10, 8, 0), now), 'Hoje');
  assert.equal(formatDayHeading(new Date(2026, 11, 9, 8, 0), now), 'Ontem');
  assert.equal(formatDayHeading(new Date(2026, 11, 11, 8, 0), now), 'Amanhã');
  assert.equal(formatDayHeading(new Date(2026, 10, 3, 8, 0), now), '3 de novembro');
  assert.equal(formatDayHeading(new Date(2025, 10, 3, 8, 0), now), '3 de novembro de 2025');
  assert.equal(noteImageCaption(new Date(2026, 11, 9, 8, 5).toISOString(), now), 'Na anotação de ontem, 08:05');
  assert.equal(noteThumbRatio(0, 10), 4 / 3);
  assert.equal(noteThumbRatio(100, 10), 1.8);
  assert.equal(noteThumbRatio(10, 100), 0.6);
});

test('the scene reference is added once', () => {
  assert.equal(withSceneReference('legal', 3), 'Sobre a cena 3 da galeria: legal');
  assert.equal(withSceneReference('Sobre a cena 3 da galeria: legal', 3), 'Sobre a cena 3 da galeria: legal');
});
