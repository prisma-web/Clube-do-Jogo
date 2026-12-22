import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMonth, formatShortDate } from './dates';
import {
  formatCycle,
  canContinueUndoChain,
  CLUB_PROGRESS_EMPTY,
  clubProgressAccessibleLabel,
  clubProgressSentence,
  cycleNextStep,
  cycleTiming,
  dayDistance,
  groupProgress,
  isRedoExpired,
  progressCountItems,
  progressCounts,
  progressGroupLabel,
  progressRank,
  progressSummary,
  projectedProgress,
  withProjectedProgress,
} from './club-view';

const now = new Date(2026, 10, 24, 15);
const at = (day: number, month = 10) => new Date(2026, month, day, 3).toISOString();

test('an open cycle counts the days left', () => {
  assert.equal(dayDistance(new Date(2026, 10, 30), now), 6);
  assert.equal(cycleTiming({ month: '2026-11', started_at: at(1), ends_at: at(30) }, false, now), 'Faltam 6 dias');
  assert.equal(cycleTiming({ month: '2026-11', started_at: at(1), ends_at: at(25) }, false, now), 'Termina amanhã');
  assert.equal(cycleTiming({ month: '2026-11', started_at: at(1), ends_at: at(24) }, false, now), 'Termina hoje');
  assert.equal(cycleTiming({ month: '2026-11', started_at: at(1), ends_at: at(20) }, false, now), 'Encerrando');
  assert.equal(cycleTiming({ month: '2026-11', started_at: at(3), ends_at: null }, false, now), 'Desde 3 nov');
});

test('a past cycle shows its dates', () => {
  assert.equal(cycleTiming({ month: '2026-08', started_at: at(1, 7), ends_at: at(31, 7), closed_at: at(1, 8) }, true, now), '1 ago – 1 set');
  assert.equal(cycleTiming({ month: '2026-08' }, true, now), null);
});

test('the diary projects into the club like the database does', () => {
  assert.equal(projectedProgress('playing'), 'started');
  assert.equal(projectedProgress('paused'), 'started');
  assert.equal(projectedProgress('completed'), 'finished');
  assert.equal(projectedProgress('want'), null);
  assert.equal(projectedProgress(null), null);
});

test('the next step of the cycle follows what the person has already done', () => {
  for (const status of [null, 'want', 'abandoned'] as const) assert.equal(cycleNextStep(status, false), 'start', String(status));
  assert.equal(cycleNextStep('paused', false), 'resume');
  assert.equal(cycleNextStep('playing', true), 'log');
  for (const status of ['finished', 'completed'] as const) {
    assert.equal(cycleNextStep(status, false), 'rate');
    assert.equal(cycleNextStep(status, true), 'done');
  }
});

test('members group by state with natural counts', () => {
  const rows = [{ status: 'started' as const }, { status: 'finished' as const }, { status: 'started' as const }, { status: 'not_started' as const }];
  assert.deepEqual(groupProgress(rows).map(group => [group.status, group.rows.length]), [['finished', 1], ['started', 2], ['not_started', 1]]);
  assert.equal(progressGroupLabel('finished', 2), '2 finalizaram');
  assert.equal(progressGroupLabel('not_started', 1), '1 não começou');
  assert.equal(progressSummary(rows), '1 finalizou · 2 jogando');
  assert.equal(progressSummary([]), '');
});

const classRows = [
  { user_id: 'ana', status: 'finished' as const, profile: { name: 'Ana' } },
  { user_id: 'bia', status: 'started' as const, profile: { name: null } },
  { user_id: 'caio', status: 'not_started' as const, profile: { name: 'Caio' } },
  { user_id: 'duda', status: 'started' as const, profile: { name: 'Duda' } },
];

test('club progress counts, its empty line and the screen-reader summary', () => {
  assert.deepEqual(progressCounts(classRows), { finished: 1, playing: 2 });
  assert.deepEqual(progressCounts([]), { finished: 0, playing: 0 });
  assert.equal(progressCountItems(0, 0), null);
  assert.equal(CLUB_PROGRESS_EMPTY, 'Ninguém começou ainda');
  assert.deepEqual(progressCountItems(1, 0), [{ value: 1, label: 'finalizou' }, { value: 0, label: 'jogando' }]);
  assert.deepEqual(progressCountItems(2, 3), [{ value: 2, label: 'finalizaram' }, { value: 3, label: 'jogando' }]);
  assert.equal(clubProgressAccessibleLabel(classRows.slice(0, 3)), 'Progresso do clube: Ana, finalizou; Membro, jogando; Caio, não começou');
});

const people = (finished: string[], started: string[], waiting: string[] = []) => [
  ...finished.map(name => ({ user_id: name, status: 'finished' as const, profile: { name } })),
  ...started.map(name => ({ user_id: name, status: 'started' as const, profile: { name } })),
  ...waiting.map(name => ({ user_id: name, status: 'not_started' as const, profile: { name } })),
];
const said = (rows: ReturnType<typeof people>, viewer?: string) => clubProgressSentence(rows, viewer).map(part => part.text).join('');

test('the club sentence says who finished and who is playing', () => {
  assert.equal(said([]), '');
  assert.equal(said(people([], [], ['Ana', 'Bruno'])), 'Ninguém começou ainda.');
  assert.equal(said(people(['Ana'], [])), 'Ana já terminou.');
  assert.equal(said(people([], ['Ana'], ['Bruno'])), 'Ana está jogando.');
  assert.equal(said(people(['Ana', 'Bruno'], [])), 'Ana e Bruno já terminaram.');
  assert.equal(said(people(['Carla'], ['Ana', 'Bruno', 'Diego', 'Elisa'])), 'Carla já terminou. Os outros quatro estão jogando.');
  assert.equal(said(people(['Carla'], ['Ana'])), 'Carla já terminou. Ana está jogando.');
  assert.equal(said(people(['Carla'], ['Ana', 'Bruno'])), 'Carla já terminou. Ana e Bruno estão jogando.');
  assert.equal(said(people(['Ana', 'Bruno', 'Carla'], ['Diego'])), 'Ana e mais dois já terminaram. Diego está jogando.');
  assert.equal(said(people(['Carla'], ['Ana', 'Bruno', 'Diego'], ['Elisa'])), 'Carla já terminou. Ana e mais dois estão jogando.');
  assert.equal(said(people(['Ana', 'Bruno', 'Carla'], [])), 'Todo mundo já terminou.');
  assert.equal(said(people([], ['Ana', 'Bruno', 'Carla'])), 'Todo mundo está jogando.');
  const crowd = Array.from({ length: 13 }, (_, index) => `P${index}`);
  assert.equal(said(people(['Ana'], crowd)), 'Ana já terminou. Os outros 13 estão jogando.');
});

test('the club sentence calls the viewer você, marks names and tells namesakes apart', () => {
  assert.equal(said(people(['Carla', 'Ana'], ['Bruno']), 'Ana'), 'Você e Carla já terminaram. Bruno está jogando.');
  assert.equal(said(people([], ['Bruno', 'Ana', 'Caio'], ['Duda']), 'Ana'), 'Você e mais dois estão jogando.');
  assert.deepEqual(clubProgressSentence(people(['Carla Mendes'], [])), [{ text: 'Carla', name: true }, { text: ' já terminou.' }]);
  assert.equal(said(people(['Ana Ribeiro'], ['Ana Souza'])), 'Ana Ribeiro já terminou. Ana Souza está jogando.');
  assert.equal(clubProgressSentence([{ user_id: 'x', status: 'started', profile: { name: null } }])[0].text, 'Membro');
});

test('members sort finished, then playing, then not started', () => {
  assert.deepEqual(['not_started', 'finished', 'started'].map(status => progressRank(status as 'not_started' | 'finished' | 'started')), [2, 0, 1]);
  assert.deepEqual([...classRows].sort((a, b) => progressRank(a.status) - progressRank(b.status)).map(row => row.user_id), ['ana', 'bia', 'duda', 'caio']);
});

test('the member sees their own diary status in the club progress before the server catches up', () => {
  assert.deepEqual(withProjectedProgress(classRows, 'caio', 'started').map(row => row.status), ['finished', 'started', 'started', 'started']);
  assert.deepEqual(withProjectedProgress(classRows, 'caio', null), classRows);
  assert.deepEqual(withProjectedProgress(classRows, null, 'finished'), classRows);
  assert.equal(classRows[2].status, 'not_started', 'the rows given are not changed');
});

test('an undone decision can keep going back while an older undo exists, and redo has a deadline', () => {
  assert.equal(canContinueUndoChain({ previousUndoEventId: 'event-1' }), true);
  assert.equal(canContinueUndoChain({ previousUndoEventId: '' }), false);
  assert.equal(canContinueUndoChain({}), false);
  assert.equal(canContinueUndoChain(null), false);
  const deadline = '2026-12-10T12:05:00.000Z';
  assert.equal(isRedoExpired(deadline, Date.parse('2026-12-10T12:04:59.999Z')), false);
  assert.equal(isRedoExpired(deadline, Date.parse(deadline)), true);
  assert.equal(isRedoExpired(undefined, 0), true);
  assert.equal(isRedoExpired('not a date', 0), true);
});

test('rótulo do ciclo: número na ordem dos meses e dia de início; sem id, o mês', () => {
  const cycles = [
    { id: 'c2', month: '2026-11', game_id: 'g2', status: 'closed' as const, started_at: '2026-11-03T12:00:00Z' },
    { id: 'c1', month: '2026-10', game_id: 'g1', status: 'closed' as const, started_at: null },
  ];
  assert.equal(formatCycle(cycles, '2026-10'), 'Ciclo 1');
  assert.equal(formatCycle(cycles, '2026-11'), `Ciclo 2 · ${formatShortDate('2026-11-03T12:00:00Z')}`);
  assert.equal(formatCycle(cycles, '2026-12'), formatMonth('2026-12'));
});
