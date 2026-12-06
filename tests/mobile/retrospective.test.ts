import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  buildRetrospectiveYear,
  createDemoRetrospectiveInput,
  DEMO_RETROSPECTIVE_YEAR,
  parseRetrospectiveCompareParam,
  type RetrospectiveComparisonTarget,
} from '@clube-do-jogo/domain';
import {
  affinityContextNote,
  barPercent,
  effectiveComparison,
  formatAverage,
  formatRank,
  RETROSPECTIVE_FURTHEST_STILL_CLOSE_NOTE,
  retrospectiveCompareParam,
  retrospectiveKpis,
  staggerDelay,
} from '../../apps/mobile/src/features/retrospective/retrospective-format';
import { readRetrospectiveFlag, retrospectiveFlagKey, writeRetrospectiveFlag } from '../../apps/mobile/src/features/retrospective/retrospective-flags';

const data = buildRetrospectiveYear(createDemoRetrospectiveInput(DEMO_RETROSPECTIVE_YEAR, 'demo-user'));
const self = data.personalByUserId['demo-user'];
const other = Object.values(data.personalByUserId).find(summary => summary.profile.id !== 'demo-user')!;

function parseCount(value: string): number {
  return Number(value.split(' ')[0]);
}

test('every club KPI tile opens the cycles that add up to its number', () => {
  const kpis = Object.fromEntries(retrospectiveKpis(data, null).map(kpi => [kpi.id, kpi]));
  assert.equal(kpis.cycles.value, String(data.stages.length));
  assert.deepEqual(kpis.cycles.entries.map(entry => entry.month), data.stages.map(stage => stage.month));
  assert.equal(kpis.finished.value, String(data.totalFinishes));
  assert.equal(kpis.finished.entries.reduce((sum, entry) => sum + parseCount(entry.value), 0), data.totalFinishes);
  assert.equal(kpis.comments.entries.reduce((sum, entry) => sum + parseCount(entry.value), 0), data.totalComments);
  assert.ok(kpis.hours.entries.length > 0);
  for (const kpi of Object.values(kpis)) assert.ok(kpi.description.length > 0);
});

test('every KPI entry names the game of its cycle so its cover can open the game', () => {
  const gameByMonth = new Map(data.stages.map(stage => [stage.month, stage.game.id]));
  for (const member of [null, other]) {
    for (const kpi of retrospectiveKpis(data, member)) {
      for (const entry of kpi.entries) assert.equal(entry.gameId, gameByMonth.get(entry.month));
    }
  }
});

test('personal KPI tiles list only that member’s contributing cycles', () => {
  const kpis = Object.fromEntries(retrospectiveKpis(data, other).map(kpi => [kpi.id, kpi]));
  assert.equal(kpis.finished.entries.length, other.finishedCount);
  assert.equal(kpis.comments.entries.reduce((sum, entry) => sum + parseCount(entry.value), 0), other.commentsCount);
  assert.equal(kpis.cycles.entries.length, other.totalCycles);
  assert.match(kpis.finished.description, new RegExp(other.profile.name!.split(' ')[0]));
  assert.match(retrospectiveKpis(data, self)[1].description, /você/);
});

test('comparison falls back to nobody for self, unknown members or a missing person', () => {
  const byId = data.personalByUserId;
  const member: RetrospectiveComparisonTarget = { kind: 'member', memberId: other.profile.id };
  assert.deepEqual(effectiveComparison(member, self.profile.id, byId), member);
  assert.deepEqual(effectiveComparison({ kind: 'club' }, self.profile.id, byId), { kind: 'club' });
  assert.deepEqual(effectiveComparison({ kind: 'member', memberId: self.profile.id }, self.profile.id, byId), { kind: 'none' });
  assert.deepEqual(effectiveComparison({ kind: 'member', memberId: 'ghost' }, self.profile.id, byId), { kind: 'none' });
  assert.deepEqual(effectiveComparison({ kind: 'club' }, null, byId), { kind: 'none' });
});

test('the comparar link param round-trips through the domain parser', () => {
  const targets: RetrospectiveComparisonTarget[] = [{ kind: 'none' }, { kind: 'club' }, { kind: 'member', memberId: other.profile.id }];
  for (const target of targets) {
    assert.deepEqual(parseRetrospectiveCompareParam(retrospectiveCompareParam(target), self.profile.id), target);
  }
});

test('the most different member still reads as close when affinity stays high', () => {
  assert.equal(affinityContextNote('furthest', { affinityPercent: 90 }), RETROSPECTIVE_FURTHEST_STILL_CLOSE_NOTE);
  assert.notEqual(affinityContextNote('furthest', { affinityPercent: 60 }), RETROSPECTIVE_FURTHEST_STILL_CLOSE_NOTE);
  assert.equal(affinityContextNote('compare', { affinityPercent: 90 }), null);
});

test('formatting helpers for comparison tables and bars', () => {
  assert.equal(formatRank(2, 6), '2º de 6');
  assert.equal(formatAverage(3.25), '3,3');
  assert.equal(formatAverage(4), '4');
  assert.equal(barPercent(7.5), 75);
  assert.equal(barPercent(12), 100);
  assert.equal(barPercent(-1), 0);
});

test('stagger delay grows by 50ms, caps, and is instant with reduced motion', () => {
  assert.deepEqual([0, 1, 3].map(index => staggerDelay(index, false)), [0, 50, 150]);
  assert.equal(staggerDelay(40, false), 400);
  assert.equal(staggerDelay(5, true), 0);
});

test('onboarding and banner flags persist once set and read as unset when storage fails', async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => { values.set(key, value); },
  };
  const onboarding = retrospectiveFlagKey('onboarding-seen', 2026);
  const banner = retrospectiveFlagKey('banner-dismissed', 2026);
  assert.notEqual(onboarding, banner);
  assert.equal(await readRetrospectiveFlag(storage, onboarding), false);
  await writeRetrospectiveFlag(storage, onboarding);
  assert.equal(await readRetrospectiveFlag(storage, onboarding), true);
  assert.equal(await readRetrospectiveFlag(storage, banner), false);
  const broken = { getItem: async () => { throw new Error('offline'); }, setItem: async () => { throw new Error('offline'); } };
  assert.equal(await readRetrospectiveFlag(broken, onboarding), false);
  await writeRetrospectiveFlag(broken, onboarding);
});

test('the public retrospective link carries member and comparison', () => {
  const script = `import { getCanonicalRetrospectiveUrl as url } from './apps/mobile/src/features/media/canonical-url.ts'; console.log(JSON.stringify([url(2026), url(2026, 'm 1'), url(2026, 'm1', 'clube'), url(2026, 'm1', 'm2'), url(2026, 'm1', 'm1'), url(2026, null, 'clube')]));`;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    cwd: process.cwd(), env: { ...process.env, EXPO_PUBLIC_SITE_URL: 'https://club.example.test' }, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const base = 'https://club.example.test/retrospectiva/2026';
  assert.deepEqual(JSON.parse(result.stdout), [
    base,
    `${base}?modo=pessoal&membro=m%201`,
    `${base}?modo=pessoal&membro=m1&comparar=clube`,
    `${base}?modo=pessoal&membro=m1&comparar=m2`,
    `${base}?modo=pessoal&membro=m1`,
    base,
  ]);
});
