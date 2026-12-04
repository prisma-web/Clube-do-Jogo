import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REWARD_THEME_IDS, type RewardGrant } from '@clube-do-jogo/domain';
import { resolveUnlockedThemeIds } from '../../apps/mobile/src/state/demo-themes';

const oriGrant = {
  id: 'grant-ori',
  reward: { kind: 'theme', theme_id: 'ori' },
} as unknown as RewardGrant;

test('demo libera os temas de recompensa além do recebido, como a web', () => {
  const ids = resolveUnlockedThemeIds([oriGrant], true);
  assert.ok(ids.includes('luminous-grove'));
  for (const id of REWARD_THEME_IDS) assert.ok(ids.includes(id));
  assert.equal(new Set(ids).size, ids.length);
});

test('conta real só libera temas recebidos como recompensa', () => {
  assert.deepEqual(resolveUnlockedThemeIds([oriGrant], false), ['luminous-grove']);
  assert.deepEqual(resolveUnlockedThemeIds([], false), []);
});
