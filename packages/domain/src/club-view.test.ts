import assert from 'node:assert/strict';
import test from 'node:test';
import { cycleNextStep, cycleTiming, dayDistance, groupProgress, progressGroupLabel, progressSummary, projectedProgress } from './club-view';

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
