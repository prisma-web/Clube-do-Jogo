import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameLog } from '@clube-do-jogo/domain';
import {
  buildTimeline,
  periodLabel,
  shortCycleMonth,
  type CyclePeriod,
  type TimelineSegment,
} from '../../apps/web/src/components/notes/periods';

const note = (id: string, createdAt: string) => ({ id, createdAt });

const noteIds = (segment: TimelineSegment<{ id: string; createdAt: string }>) =>
  segment.entries.map((entry) => (entry.kind === 'day' ? entry.notes.map((item) => item.id) : entry.label));

const november: CyclePeriod = {
  clubId: 'club-a',
  clubName: 'Catálogo Local',
  month: '2026-11',
  startedAt: '2026-11-01T03:00:00.000Z',
  endedAt: null,
};
const august: CyclePeriod = {
  clubId: 'club-b',
  clubName: 'Amigos',
  month: '2026-08',
  startedAt: '2026-08-01T03:00:00.000Z',
  endedAt: '2026-09-01T03:00:00.000Z',
};

test('cycle months read as short month and year', () => {
  assert.equal(shortCycleMonth('2026-11'), 'nov 2026');
  assert.equal(shortCycleMonth('2026-01'), 'jan 2026');
  assert.equal(shortCycleMonth('broken'), 'broken');
});

test('a period label names every club of the overlap', () => {
  assert.equal(periodLabel([november]), 'Durante o ciclo de Catálogo Local · nov 2026');
  assert.equal(periodLabel([{ ...august, month: '2026-11' }, november]), 'Durante o ciclo de Amigos e Catálogo Local · nov 2026');
});

test('notes are cut into period segments and calendar days, in creation order', () => {
  const segments = buildTimeline(
    [
      note('late', '2026-11-20T15:00:00.000Z'),
      note('before', '2026-07-10T15:00:00.000Z'),
      note('aug-1', '2026-08-05T15:00:00.000Z'),
      note('aug-2', '2026-08-05T18:00:00.000Z'),
      note('between', '2026-10-02T15:00:00.000Z'),
      note('nov', '2026-11-03T15:00:00.000Z'),
    ],
    [november, august],
  );
  assert.deepEqual(segments.map((segment) => segment.label), [
    null,
    'Durante o ciclo de Amigos · ago 2026',
    null,
    'Durante o ciclo de Catálogo Local · nov 2026',
  ]);
  assert.deepEqual(noteIds(segments[1]), [['aug-1', 'aug-2']]);
  assert.deepEqual(noteIds(segments[3]), [['nov'], ['late']]);
});

test('registros separate the notes of the days they started and ended', () => {
  const registro: GameLog = {
    id: 'first', user_id: 'me', game_id: 'hades', played_on: '2026-08-06', status_after: 'finished', rating: 8, liked: false,
    review: null, spoiler: false, platform: null, replay: false, visibility: 'public', created_at: '2026-08-05T12:00:00.000Z',
    started_on: '2026-08-05', started_precision: 'day', ended_precision: 'day',
  };
  const segments = buildTimeline(
    [note('during', '2026-08-05T15:00:00.000Z'), note('after', '2026-08-07T15:00:00.000Z')],
    [august],
    [registro],
  );
  assert.deepEqual(segments.map((segment) => segment.label), ['Durante o ciclo de Amigos · ago 2026']);
  assert.deepEqual(noteIds(segments[0]), ['Começou', ['during'], 'Terminou', ['after']]);
});

test('without periods everything is one unlabeled segment; closed cycles end where they closed', () => {
  assert.deepEqual(buildTimeline([note('a', '2026-08-05T15:00:00.000Z')], []).map((segment) => segment.label), [null]);
  const after = buildTimeline([note('a', '2026-09-02T15:00:00.000Z')], [august]);
  assert.equal(after[0].label, null);
  assert.deepEqual(buildTimeline([], [november]), []);
});
