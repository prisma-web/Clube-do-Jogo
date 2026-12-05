import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  filterRankingBySearch,
  friendlyRankingDay,
  groupRankingByDay,
  groupRankingByPlacement,
  rankingGroups,
  rankingPlacements,
  rankingPointsUnit,
  startsPlacement,
  takeRankingGroups,
} from './ranking-view';
import type { RankingItem } from './types';

function makeItem(options: {
  id: string;
  title: string;
  totalPoints: number;
  addedAt?: string;
  genres?: string[];
  platforms?: string[];
}): RankingItem {
  return {
    game: {
      id: options.id,
      title: options.title,
      duration_hours: 10,
      image_url: '',
      description: '',
      genres: options.genres ?? [],
      platforms: options.platforms ?? [],
    },
    addedAt: options.addedAt ?? '2026-09-01T12:00:00.000Z',
    choiceCounts: { would_play: 0, neutral: 0, would_not_play: 0 },
    choiceProfiles: { would_play: [], neutral: [], would_not_play: [] },
    myChoice: null,
    votesCount: 0,
    completedCount: 0,
    voters: [],
    completedBy: [],
    playtimePoints: 0,
    ratingMultiplier: 1,
    totalPoints: options.totalPoints,
    legacyTotalPoints: options.totalPoints,
    votedByMe: false,
    completedByMe: false,
    inBacklog: false,
  };
}

test('filterRankingBySearch matches by accent-insensitive title', () => {
  const items = [makeItem({ id: 'a', title: 'Hades', totalPoints: 10 }), makeItem({ id: 'b', title: 'Ação Total', totalPoints: 5 })];
  const result = filterRankingBySearch(items, 'acao');
  assert.deepEqual(result.map(item => item.game.id), ['b']);
});

test('filterRankingBySearch matches by genre and platform', () => {
  const items = [
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10, genres: ['Roguelike'], platforms: ['PC'] }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 5, genres: ['Plataforma'], platforms: ['Switch'] }),
  ];
  assert.deepEqual(filterRankingBySearch(items, 'roguelike').map(item => item.game.id), ['a']);
  assert.deepEqual(filterRankingBySearch(items, 'switch').map(item => item.game.id), ['b']);
});

test('filterRankingBySearch returns everything for an empty query', () => {
  const items = [makeItem({ id: 'a', title: 'Hades', totalPoints: 10 })];
  assert.equal(filterRankingBySearch(items, '   ').length, 1);
});

test('rankingPlacements ties games with equal points at the same placement', () => {
  const items = [
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10 }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 10 }),
    makeItem({ id: 'c', title: 'Outer Wilds', totalPoints: 5 }),
  ];
  const placements = rankingPlacements(items);
  assert.equal(placements.get('a'), 1);
  assert.equal(placements.get('b'), 1);
  assert.equal(placements.get('c'), 2);
});

test('groupRankingByPlacement keeps tied games together under one placement and score', () => {
  const groups = groupRankingByPlacement([
    makeItem({ id: 'c', title: 'Outer Wilds', totalPoints: 5 }),
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10 }),
    makeItem({ id: 'd', title: 'Tunic', totalPoints: 5 }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 10 }),
  ]);
  assert.deepEqual(groups.map(group => [group.label, group.points, group.items.map(item => item.game.title)]), [
    ['1º', 10, ['Celeste', 'Hades']],
    ['2º', 5, ['Outer Wilds', 'Tunic']],
  ]);
});

test('a search keeps the placement each game has in the whole ranking', () => {
  const ranking = [
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10 }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 7 }),
    makeItem({ id: 'c', title: 'Outer Wilds', totalPoints: -1 }),
  ];
  assert.deepEqual(rankingGroups(ranking, 'ranking', 'outer').map(group => group.placement), [3]);
});

test('the recent view groups by day, newest first, without placements', () => {
  const groups = rankingGroups([
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10, addedAt: '2026-08-01T12:00:00.000Z' }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 7, addedAt: '2026-08-03T12:00:00.000Z' }),
  ], 'recent');
  assert.deepEqual(groups.map(group => [group.key, group.placement, group.points]), [
    ['2026-08-03', null, null],
    ['2026-08-01', null, null],
  ]);
});

test('takeRankingGroups never cuts a tie in half', () => {
  const groups = groupRankingByPlacement([
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10 }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 5 }),
    makeItem({ id: 'c', title: 'Outer Wilds', totalPoints: 5 }),
    makeItem({ id: 'd', title: 'Tunic', totalPoints: 1 }),
  ]);
  assert.deepEqual(takeRankingGroups(groups, 2).map(group => group.items.length), [1, 2]);
  assert.deepEqual(takeRankingGroups(groups, 1).map(group => group.items.length), [1]);
});

test('rankingPointsUnit is singular only for one point, up or down', () => {
  assert.deepEqual([-2, -1, 0, 1, 2].map(rankingPointsUnit), ['pontos', 'ponto', 'pontos', 'ponto', 'pontos']);
});

test('friendlyRankingDay labels the current Fortaleza day as Hoje', () => {
  const now = new Date('2026-09-10T01:00:00.000Z');
  assert.equal(friendlyRankingDay('2026-09-10T01:00:00.000Z', now), 'Hoje');
});

test('friendlyRankingDay labels the previous Fortaleza day as Ontem', () => {
  const now = new Date('2026-09-10T13:00:00.000Z');
  assert.equal(friendlyRankingDay('2026-09-09T23:30:00.000Z', now), 'Ontem');
});

test('friendlyRankingDay groups by the Fortaleza calendar day, not UTC', () => {
  const now = new Date('2026-09-10T13:00:00.000Z');
  assert.equal(friendlyRankingDay('2026-09-10T02:30:00.000Z', now), 'Ontem');
});

test('friendlyRankingDay formats older dates without the year when it matches', () => {
  const now = new Date('2026-09-10T13:00:00.000Z');
  assert.equal(friendlyRankingDay('2026-09-01T13:00:00.000Z', now), '01 de setembro');
});

test('groupRankingByDay groups items on the same Fortaleza day even across UTC midnight', () => {
  const items = [
    makeItem({ id: 'a', title: 'Hades', totalPoints: 10, addedAt: '2026-09-09T22:00:00.000Z' }),
    makeItem({ id: 'b', title: 'Celeste', totalPoints: 5, addedAt: '2026-09-09T23:30:00.000Z' }),
  ];
  const groups = groupRankingByDay(items, new Date('2026-09-10T13:00:00.000Z'));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 2);
});

test('startsPlacement marks only the first row of each tie', () => {
  const rows = [1, 1, 3, 4, 4].map(rank => ({ rank }));
  assert.deepEqual(rows.map((_, index) => startsPlacement(rows, index)), [true, false, true, true, false]);
});

test('a secret ballot lists the games A–Z in one group, with no placement or points', () => {
  const items = [
    makeItem({ id: 'z', title: 'Zelda', totalPoints: 5 }),
    makeItem({ id: 'a', title: 'Ábzu', totalPoints: 0 }),
    makeItem({ id: 'c', title: 'celeste', totalPoints: 9 }),
  ];
  const groups = rankingGroups(items, 'ranking', '', { secret: true });
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].items.map(item => item.game.id), ['a', 'c', 'z']);
  assert.equal(groups[0].placement, null);
  assert.equal(groups[0].points, null);
  assert.equal(groups[0].label, 'Jogos na votação');
  assert.deepEqual(rankingGroups([], 'ranking', '', { secret: true }), []);
  assert.equal(rankingGroups(items, 'recent', '', { secret: true })[0].placement, null);
});
