import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRewardEligibility,
  markRewardGrantSeen,
  nextUnseenRewardGrant,
  themeIdFromReward,
  unlockedThemeIds,
  type RewardGrant,
} from './rewards';

function grant(themeId: string | null, kind: 'theme' = 'theme'): RewardGrant {
  return {
    id: `grant-${themeId || kind}`,
    reward_id: 'reward-1',
    granted_at: '2026-09-10T10:00:00.000Z',
    seen_at: null,
    reward: {
      id: 'reward-1', club_month: '2026-09', code: 'test', kind, name: 'Teste', description: null, theme_id: themeId, image_url: null,
    },
  };
}

test('recognizes server eligibility values without deciding eligibility locally', () => {
  assert.equal(isRewardEligibility('finished'), true);
  assert.equal(isRewardEligibility('all_members'), true);
  assert.equal(isRewardEligibility('started'), false);
  assert.equal(isRewardEligibility(null), false);
});

test('derives only known theme unlocks and deduplicates grants', () => {
  assert.equal(themeIdFromReward({ kind: 'theme', theme_id: 'luminous-grove' }), 'luminous-grove');
  assert.equal(themeIdFromReward({ kind: 'theme', theme_id: 'ori' }), 'luminous-grove', 'legacy ids still unlock');
  assert.equal(themeIdFromReward({ kind: 'theme', theme_id: 'not-a-theme' }), null);
  assert.equal(themeIdFromReward({ kind: 'other', theme_id: 'ori' } as Pick<RewardGrant['reward'], 'kind' | 'theme_id'>), null);
  assert.deepEqual(unlockedThemeIds([
    grant('ori'), grant('ori'), grant('cosmic-campfire'), grant(null), grant('crossing', 'theme'),
  ]), ['luminous-grove', 'cosmic-campfire', 'peaceful-island']);
});

function granted(id: string, grantedAt: string, seenAt: string | null = null): RewardGrant {
  return { ...grant('luminous-grove'), id, granted_at: grantedAt, seen_at: seenAt };
}

const newestFirst = [
  granted('grant-october', '2026-10-10T10:00:00.000Z'),
  granted('grant-september', '2026-09-10T10:00:00.000Z'),
  granted('grant-august', '2026-08-10T10:00:00.000Z', '2026-08-11T09:00:00.000Z'),
];

test('there is no unseen grant without grants or once every grant was seen', () => {
  assert.equal(nextUnseenRewardGrant([]), null);
  assert.equal(nextUnseenRewardGrant([granted('grant-seen', '2026-09-10T10:00:00.000Z', '2026-09-11T10:00:00.000Z')]), null);
});

test('the next unseen grant is the first unseen one in the newest-first list the server returns', () => {
  assert.equal(nextUnseenRewardGrant(newestFirst)?.id, 'grant-october');
  assert.equal(nextUnseenRewardGrant(newestFirst.slice(1))?.id, 'grant-september');
});

test('a grant dismissed on this screen gives way to the next unseen one', () => {
  assert.equal(nextUnseenRewardGrant(newestFirst, ['grant-october'])?.id, 'grant-september');
  assert.equal(nextUnseenRewardGrant(newestFirst, ['grant-october', 'grant-september']), null);
});

test('marking a grant seen stamps only that grant and keeps the first seen time', () => {
  const marked = markRewardGrantSeen(newestFirst, 'grant-october', '2026-10-12T08:00:00.000Z');
  assert.deepEqual(marked.map(item => item.seen_at), [
    '2026-10-12T08:00:00.000Z',
    null,
    '2026-08-11T09:00:00.000Z',
  ]);
  assert.equal(nextUnseenRewardGrant(marked)?.id, 'grant-september');
  const again = markRewardGrantSeen(newestFirst, 'grant-august', '2026-10-12T08:00:00.000Z');
  assert.equal(again[2]?.seen_at, '2026-08-11T09:00:00.000Z');
  assert.equal(again[2], newestFirst[2]);
  assert.deepEqual(markRewardGrantSeen(newestFirst, 'missing', '2026-10-12T08:00:00.000Z'), newestFirst);
  assert.equal(newestFirst[0]?.seen_at, null);
});
