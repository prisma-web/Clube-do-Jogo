import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderUserPlatforms, sortUserPlatforms, withoutUserPlatform, withUserPlatform } from './user-platforms';
import type { UserPlatform } from './types';

const pc: UserPlatform = { igdb_platform_id: 6, name: 'PC (Microsoft Windows)' };
const ps5: UserPlatform = { igdb_platform_id: 167, name: 'PlayStation 5' };
const switch1: UserPlatform = { igdb_platform_id: 130, name: 'Nintendo Switch' };
const ids = (platforms: readonly UserPlatform[]) => platforms.map(platform => platform.igdb_platform_id);

test('consoles without a chosen order stay alphabetical, after the ordered ones', () => {
  assert.deepEqual(ids(sortUserPlatforms([ps5, pc, switch1])), [130, 6, 167]);
  assert.deepEqual(ids(sortUserPlatforms([{ ...ps5, position: 2 }, pc, { ...switch1, position: 1 }])), [130, 167, 6]);
});

test('reordering numbers the listed consoles and leaves the rest at the end', () => {
  const next = orderUserPlatforms([pc, ps5, switch1], [167, 6]);
  assert.deepEqual(next.map(platform => [platform.igdb_platform_id, platform.position]), [[167, 1], [6, 2], [130, null]]);
  assert.deepEqual(ids(orderUserPlatforms([pc], [999, 6])), [6]);
});

test('a console added after reordering goes to the end and removal keeps the order', () => {
  const ordered = orderUserPlatforms([pc, ps5], [167, 6]);
  const added = withUserPlatform(ordered, { ...switch1, position: 1 });
  assert.deepEqual(ids(added), [167, 6, 130]);
  assert.equal(added[2].position, null);
  assert.deepEqual(ids(withoutUserPlatform(added, 167)), [6, 130]);
});
