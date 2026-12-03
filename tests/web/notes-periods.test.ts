import { expect, test } from '@playwright/test';
import {
  buildTimeline,
  periodLabel,
  shortCycleMonth,
  type CyclePeriod,
} from '../../apps/web/src/components/notes/periods';

const note = (id: string, createdAt: string) => ({ id, createdAt });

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
  expect(shortCycleMonth('2026-11')).toBe('nov 2026');
  expect(shortCycleMonth('2026-01')).toBe('jan 2026');
  expect(shortCycleMonth('broken')).toBe('broken');
});

test('a period label names every club of the overlap', () => {
  expect(periodLabel([november])).toBe('Durante o ciclo de Catálogo Local · nov 2026');
  expect(periodLabel([{ ...august, month: '2026-11' }, november])).toBe(
    'Durante o ciclo de Amigos e Catálogo Local · nov 2026',
  );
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
  expect(segments.map((segment) => segment.label)).toEqual([
    null,
    'Durante o ciclo de Amigos · ago 2026',
    null,
    'Durante o ciclo de Catálogo Local · nov 2026',
  ]);
  expect(segments[1].days).toHaveLength(1);
  expect(segments[1].days[0].notes.map((item) => item.id)).toEqual(['aug-1', 'aug-2']);
  expect(segments[3].days.map((day) => day.notes.map((item) => item.id))).toEqual([['nov'], ['late']]);
});

test('without periods everything is one unlabeled segment; closed cycles end where they closed', () => {
  expect(buildTimeline([note('a', '2026-08-05T15:00:00.000Z')], []).map((segment) => segment.label)).toEqual([null]);
  const after = buildTimeline([note('a', '2026-09-02T15:00:00.000Z')], [august]);
  expect(after[0].label).toBeNull();
  expect(buildTimeline([], [november])).toEqual([]);
});
