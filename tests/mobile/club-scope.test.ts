import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { DEMO_CLUB, type ClubMembership } from '@clube-do-jogo/data';
import { CLUB_OPEN_FAILED } from '@clube-do-jogo/domain';
import { clubScopeTarget, demoClubSelection, isSwitchingClub, scopedClubSession, type ClubScopeLoad } from '../../apps/mobile/src/state/club-session';

const membership = (id: string, slug: string, role: ClubMembership['role'] = 'member'): ClubMembership => ({ id, name: `Clube ${slug}`, slug, role, joinedAt: '2026-01-01' });
const alpha = membership('club-a', 'alfa', 'owner');
const beta = membership('club-b', 'beta');

const root = {
  ready: true,
  error: null,
  clubs: [alpha, beta],
  club: alpha,
  clubId: alpha.id,
  clubRole: 'owner' as const,
  isAdmin: true,
  selectedMonth: '2026-12',
  activeMonth: '2026-12',
  months: ['2026-12', '2026-11'],
  isHistorical: false,
};

const betaLoad: ClubScopeLoad = { clubRole: 'member', isAdmin: false, selectedMonth: '2026-10', activeMonth: '2026-10', months: ['2026-10', '2026-09'] };

test('a screen for the active club uses the app session; another club gets its own scope; an unknown slug has no club', () => {
  assert.deepEqual(clubScopeTarget(root, 'alfa'), { kind: 'root' });
  assert.deepEqual(clubScopeTarget(root, 'beta'), { kind: 'scoped', club: beta });
  assert.deepEqual(clubScopeTarget(root, 'gama'), { kind: 'missing' });
});

test('a scoped screen sees its own club, role and months while the active club stays untouched', () => {
  const before = structuredClone(root);
  const scoped = scopedClubSession(root, beta, { data: betaLoad, failed: false, month: null });
  assert.equal(scoped.clubId, beta.id);
  assert.equal(scoped.club, beta);
  assert.equal(scoped.clubRole, 'member');
  assert.equal(scoped.isAdmin, false);
  assert.deepEqual([scoped.selectedMonth, scoped.activeMonth, scoped.months], ['2026-10', '2026-10', ['2026-10', '2026-09']]);
  assert.equal(scoped.isHistorical, false);
  assert.deepEqual(root, before);
});

test('a scoped screen waits for its club, reports a failed load, and only picks months its club has', () => {
  const loading = scopedClubSession(root, beta, { failed: false, month: null });
  assert.equal(loading.ready, false);
  assert.equal(loading.clubRole, null);
  assert.equal(loading.isAdmin, false);
  const failed = scopedClubSession(root, beta, { failed: true, month: null });
  assert.equal(failed.ready, true);
  assert.equal(failed.error, CLUB_OPEN_FAILED);
  assert.equal(scopedClubSession(root, beta, { data: betaLoad, failed: false, month: '2026-09' }).isHistorical, true);
  assert.equal(scopedClubSession(root, beta, { data: betaLoad, failed: false, month: '2026-12' }).selectedMonth, '2026-10');
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

test('only explicit actions change the active club: no screen selects its own club when it mounts', () => {
  const src = join(import.meta.dirname, '../../apps/mobile/src');
  const callers = sources(src)
    .filter((path) => /\bselectClub\(/.test(readFileSync(path, 'utf8')))
    .map((path) => relative(src, path))
    .sort();
  assert.deepEqual(callers, [
    'areas/club-admin/ClubsPage.tsx',
    'areas/club-admin/pieces.tsx',
    'areas/club/ClubSwitcher.tsx',
    'boot/app-provider.tsx',
    'state/notification-bridge.tsx',
  ]);
});

test('the demo session belongs to the demo club, so its page opens on the app session', () => {
  const demo = demoClubSelection();
  assert.deepEqual(clubScopeTarget(demo, DEMO_CLUB.slug), { kind: 'root' });
  assert.deepEqual(demo.clubs.find((club) => club.id === demo.clubId), DEMO_CLUB);
});

test('changing club opens the club tab at the tap and shows its skeleton until the new club loads', () => {
  assert.equal(isSwitchingClub({ switchingClubId: beta.id, club: alpha }), true);
  assert.equal(isSwitchingClub({ switchingClubId: beta.id, club: beta }), false);
  assert.equal(isSwitchingClub({ switchingClubId: null, club: alpha }), false);
  assert.equal(isSwitchingClub({ switchingClubId: beta.id, club: alpha }, 'alfa'), false);
  const src = join(import.meta.dirname, '../../apps/mobile/src');
  for (const path of ['areas/club-admin/ClubsPage.tsx', 'areas/club-admin/pieces.tsx', 'areas/club/ClubSwitcher.tsx']) {
    const code = readFileSync(join(src, path), 'utf8');
    assert.doesNotMatch(code, /await selectClub\(|selectClub\([^)]*\)\.then\(/, path);
    const lines = code.split('\n');
    const call = lines.findIndex((line) => line.includes('selectClub('));
    assert.match(lines[call - 1], /\bgo\(/, path);
  }
});
