import assert from 'node:assert/strict';
import test from 'node:test';
import type { CacheStorage } from '@clube-do-jogo/client';
import type { ClubMembership } from '@clube-do-jogo/data';
import { forgetSessionSnapshots, readSessionSnapshot, SESSION_SNAPSHOT, sessionSnapshotKey, writeSessionSnapshot, type ClubSessionLoad } from '../../apps/mobile/src/boot/session-snapshot';

function memory(): CacheStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    keys: () => [...items.keys()],
  };
}

const club: ClubMembership = { id: 'club-a', name: 'Clube Alfa', slug: 'alfa', role: 'owner', joinedAt: '2026-01-01' };

const loaded = (userId: string): ClubSessionLoad => ({
  profile: { id: userId, name: 'Ana', avatar_url: null, created_at: '2026-01-01' },
  isAdmin: false,
  clubRole: 'owner',
  clubs: [club],
  clubId: club.id,
  selectedMonth: '2026-11',
  activeMonth: '2026-12',
  months: ['2026-12', '2026-11'],
});

test('the last loaded session paints the next start for the same member only', () => {
  const storage = memory();
  writeSessionSnapshot(storage, 'user-1', loaded('user-1'), 1_000);
  assert.deepEqual(readSessionSnapshot(storage, 'user-1', 2_000), loaded('user-1'));
  assert.equal(readSessionSnapshot(storage, 'user-2', 2_000), null);
});

test('a snapshot older than its limit, of another shape or of another version is ignored', () => {
  const storage = memory();
  writeSessionSnapshot(storage, 'user-1', loaded('user-1'), 0);
  assert.equal(readSessionSnapshot(storage, 'user-1', SESSION_SNAPSHOT.maxAge + 1), null);

  storage.setItem(sessionSnapshotKey('user-1'), JSON.stringify({ version: SESSION_SNAPSHOT.version + 1, userId: 'user-1', savedAt: 0, session: loaded('user-1') }));
  assert.equal(readSessionSnapshot(storage, 'user-1', 1), null);

  storage.setItem(sessionSnapshotKey('user-1'), JSON.stringify({ version: SESSION_SNAPSHOT.version, userId: 'user-1', savedAt: 0, session: { ...loaded('user-1'), clubId: 'club-gone' } }));
  assert.equal(readSessionSnapshot(storage, 'user-1', 1), null, 'the active club must be one of the stored memberships');

  storage.setItem(sessionSnapshotKey('user-1'), JSON.stringify({ version: SESSION_SNAPSHOT.version, userId: 'user-1', savedAt: 0, session: loaded('user-2') }));
  assert.equal(readSessionSnapshot(storage, 'user-1', 1), null, 'a profile of someone else is never shown');

  storage.setItem(sessionSnapshotKey('user-1'), '{not json');
  assert.equal(readSessionSnapshot(storage, 'user-1', 1), null);
});

test('writing keeps only the current member, and forgetting removes every snapshot but nothing else', () => {
  const storage = memory();
  storage.setItem('clube-do-jogo:queries:user-1', '{}');
  writeSessionSnapshot(storage, 'user-1', loaded('user-1'));
  writeSessionSnapshot(storage, 'user-2', loaded('user-2'));
  assert.equal(storage.items.has(sessionSnapshotKey('user-1')), false);
  assert.ok(storage.items.has(sessionSnapshotKey('user-2')));
  forgetSessionSnapshots(storage);
  assert.deepEqual([...storage.items.keys()], ['clube-do-jogo:queries:user-1']);
});
