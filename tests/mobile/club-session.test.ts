import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activeClubStorageKey,
  resolveCycleSelection,
  selectedMonthStorageKey,
} from '../../apps/mobile/src/state/club-session';

test('the active club is remembered per account and the browsed month per club', () => {
  assert.equal(activeClubStorageKey('user/1'), '@clube-do-jogo/active-club/user%2F1');
  assert.notEqual(activeClubStorageKey('a'), activeClubStorageKey('b'));
  assert.equal(selectedMonthStorageKey('club-a'), '@clube-do-jogo/selected-month/club-a');
  assert.notEqual(selectedMonthStorageKey('club-a'), selectedMonthStorageKey('club-b'));
  assert.equal(selectedMonthStorageKey(null), '@clube-do-jogo/selected-month');
});

test('cycle selection keeps a month the club has, else the active cycle', () => {
  const cycles = { cycles: [], months: ['2026-11', '2026-10'], activeMonth: '2026-11' };
  assert.deepEqual(resolveCycleSelection(cycles, '2026-10'), { selectedMonth: '2026-10', activeMonth: '2026-11', months: ['2026-11', '2026-10'] });
  // A month remembered from another club's calendar does not leak into this one.
  assert.deepEqual(resolveCycleSelection(cycles, '2025-01'), { selectedMonth: '2026-11', activeMonth: '2026-11', months: ['2026-11', '2026-10'] });
});

test('a club without cycles (or no club at all) still has a current month to show', () => {
  const now = new Date(2026, 10, 23);
  assert.deepEqual(resolveCycleSelection({ cycles: [], months: [], activeMonth: '' }, '2026-01', now), {
    selectedMonth: '2026-11', activeMonth: '2026-11', months: ['2026-11'],
  });
  assert.deepEqual(resolveCycleSelection(null, null, now), { selectedMonth: '2026-11', activeMonth: '2026-11', months: ['2026-11'] });
});
