import { expect, test } from '@playwright/test';
import { pendingGames } from '../../apps/web/src/lib/quick-voting';
import type { RankingItem } from '../../apps/web/src/lib/types';

function item(id: string, day: number, votedByMe = false) {
  return { game: { id }, addedAt: `2026-11-${String(day).padStart(2, '0')}`, votedByMe } as unknown as RankingItem;
}

const games = Array.from({ length: 10 }, (_, index) => item(`game-${index + 1}`, index + 1));
const ids = (items: readonly RankingItem[]) => items.map(entry => entry.game.id);

test('shows the newest eight unanswered games', () => {
  expect(ids(pendingGames(games, []))).toEqual(['game-10', 'game-9', 'game-8', 'game-7', 'game-6', 'game-5', 'game-4', 'game-3']);
});

test('games answered this session make room for older pending games', () => {
  const neutral = ['game-10', 'game-9', 'game-8', 'game-7', 'game-6', 'game-5', 'game-4', 'game-3'];
  expect(ids(pendingGames(games, neutral))).toEqual(['game-2', 'game-1']);
});

test('games with a vote are not pending', () => {
  expect(ids(pendingGames([item('voted', 5, true), item('open', 4)], []))).toEqual(['open']);
});
