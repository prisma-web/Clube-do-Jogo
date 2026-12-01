import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeClubBadges,
  type ClubBadge,
  type ClubBadgeCycleRow,
  type ClubBadgeInput,
  type ClubBadgeProgressRow,
} from './badges';
import { createDemoClubBadgeInput } from './badges-demo';
import type { ProgressStatus } from './types';

function cycle(month: string, gameId: string, status: 'active' | 'closed' = 'closed'): ClubBadgeCycleRow {
  return {
    month,
    game_id: gameId,
    status,
    started_at: `${month}-01T00:00:00.000Z`,
    closed_at: status === 'closed' ? `${month}-28T23:00:00.000Z` : null,
  };
}

function progress(userId: string, gameId: string, status: ProgressStatus, finishedAt: string | null = null): ClubBadgeProgressRow {
  return { user_id: userId, game_id: gameId, status, finished_at: finishedAt };
}

function input(overrides: Partial<ClubBadgeInput>): ClubBadgeInput {
  return {
    cycles: [],
    games: ['g1', 'g2', 'g3', 'g4', 'g5'].map(id => ({ id, title: `Jogo ${id}`, image_url: `https://img/${id}.jpg` })),
    progressSnapshots: [],
    liveProgress: [],
    comments: [],
    reactions: [],
    ...overrides,
  };
}

function summary(badges: readonly ClubBadge[] | undefined) {
  return (badges ?? []).map(badge => `${badge.kind}:${badge.month}:${badge.game.title}`);
}

const finishedInEach = (userId: string, gameIds: readonly string[]) => gameIds.map((gameId, index) =>
  progress(userId, gameId, 'finished', `2026-0${index + 1}-10T00:00:00.000Z`));

test('a member who finishes three months in a row earns a streak carrying the last game', () => {
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-01', 'g1'), cycle('2026-02', 'g2'), cycle('2026-03', 'g3'), cycle('2026-04', 'g4')],
    liveProgress: [
      ...finishedInEach('ana', ['g1', 'g2', 'g3']),
      progress('ana', 'g4', 'started'),
      ...finishedInEach('bea', ['g1', 'g2']),
      progress('bea', 'g3', 'not_started'),
    ],
  }));
  const streak = badges.ana?.find(badge => badge.kind === 'finish_streak');
  assert.deepEqual(streak && { months: streak.kind === 'finish_streak' ? streak.months : 0, month: streak.month, game: streak.game.title }, { months: 3, month: '2026-03', game: 'Jogo g3' });
  assert.equal(badges.bea?.some(badge => badge.kind === 'finish_streak') ?? false, false);
});

test('the month in progress extends a streak but does not break it', () => {
  const months = [cycle('2026-01', 'g1'), cycle('2026-02', 'g2'), cycle('2026-03', 'g3'), cycle('2026-04', 'g4', 'active')];
  const open = computeClubBadges(input({ cycles: months, liveProgress: [...finishedInEach('ana', ['g1', 'g2', 'g3']), progress('ana', 'g4', 'started')] }));
  const extended = computeClubBadges(input({ cycles: months, liveProgress: finishedInEach('ana', ['g1', 'g2', 'g3', 'g4']) }));
  const streakOf = (badges: readonly ClubBadge[] | undefined) => badges?.find(badge => badge.kind === 'finish_streak');
  assert.deepEqual([streakOf(open.ana)?.month, streakOf(extended.ana)?.month], ['2026-03', '2026-04']);
  assert.equal(streakOf(open.ana)?.id, streakOf(extended.ana)?.id);
});

test('the first member to finish inside the cycle window gets the month badge', () => {
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-02', 'g2')],
    liveProgress: [
      progress('early', 'g2', 'finished', '2026-01-20T00:00:00.000Z'),
      progress('ana', 'g2', 'finished', '2026-02-12T00:00:00.000Z'),
      progress('bea', 'g2', 'finished', '2026-02-05T00:00:00.000Z'),
      progress('caio', 'g2', 'finished', null),
    ],
  }));
  assert.deepEqual(summary(badges.bea), ['first_finisher:2026-02:Jogo g2']);
  assert.equal(badges.early, undefined);
  assert.equal(badges.ana, undefined);
});

test('closed cycles read the frozen snapshot instead of live progress', () => {
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-02', 'g2')],
    progressSnapshots: [{ ...progress('ana', 'g2', 'finished', '2026-02-10T00:00:00.000Z'), cycle_month: '2026-02' }],
    liveProgress: [progress('bea', 'g2', 'finished', '2026-02-01T00:00:00.000Z')],
  }));
  assert.deepEqual(Object.keys(badges), ['ana']);
});

test('comment of the month goes to the closed-month comment with the most distinct reactors', () => {
  const comments = [
    { id: 'c1', user_id: 'ana', game_id: 'g1', club_month: '2026-01', created_at: '2026-01-03T00:00:00.000Z' },
    { id: 'c2', user_id: 'bea', game_id: 'g1', club_month: '2026-01', created_at: '2026-01-02T00:00:00.000Z' },
    { id: 'c3', user_id: 'caio', game_id: 'g1', club_month: '2026-01', created_at: '2026-01-04T00:00:00.000Z' },
    { id: 'c4', user_id: 'caio', game_id: 'g2', club_month: '2026-02', created_at: '2026-02-04T00:00:00.000Z' },
  ];
  const react = (commentId: string, month: string, users: string[]) => users.map(userId => ({ comment_id: commentId, user_id: userId, club_month: month }));
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-01', 'g1'), cycle('2026-02', 'g2', 'active')],
    comments,
    reactions: [
      ...react('c1', '2026-01', ['bea', 'caio', 'bea']),
      ...react('c2', '2026-01', ['ana', 'caio']),
      ...react('c3', '2026-01', ['caio', 'caio', 'ana']),
      ...react('c4', '2026-02', ['ana', 'bea', 'dani']),
    ],
  }));
  assert.deepEqual(summary(badges.bea), ['comment_of_month:2026-01:Jogo g1']);
  assert.equal(badges.ana, undefined);
  assert.equal(badges.caio, undefined);
});

test('a month without enough reactions has no comment of the month', () => {
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-01', 'g1')],
    comments: [{ id: 'c1', user_id: 'ana', game_id: 'g1', club_month: '2026-01', created_at: '2026-01-03T00:00:00.000Z' }],
    reactions: [{ comment_id: 'c1', user_id: 'bea', club_month: '2026-01' }],
  }));
  assert.deepEqual(badges, {});
});

test('badges are listed newest month first', () => {
  const badges = computeClubBadges(input({
    cycles: [cycle('2026-01', 'g1'), cycle('2026-02', 'g2'), cycle('2026-03', 'g3')],
    liveProgress: finishedInEach('ana', ['g1', 'g2', 'g3']),
  }));
  assert.deepEqual(summary(badges.ana), [
    'finish_streak:2026-03:Jogo g3',
    'first_finisher:2026-03:Jogo g3',
    'first_finisher:2026-02:Jogo g2',
    'first_finisher:2026-01:Jogo g1',
  ]);
});

test('demo data gives the demo member and the club a few badges with covers', () => {
  const badges = computeClubBadges(createDemoClubBadgeInput());
  assert.deepEqual(summary(badges['demo-user']), [
    'finish_streak:2026-09:Hades',
    'comment_of_month:2026-09:Hades',
    'first_finisher:2026-08:Outer Wilds',
  ]);
  assert.ok(Object.keys(badges).length >= 4);
  assert.ok(Object.values(badges).flat().every(badge => badge.game.image_url));
});
