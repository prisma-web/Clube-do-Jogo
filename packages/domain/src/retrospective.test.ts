import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import {
  buildRetrospectiveYear,
  computeRetrospectiveClubComparison,
  computeRetrospectiveMapPoints,
  computeRetrospectiveMemberComparison,
  computeRetrospectivePairAffinity,
  parseRetrospectiveCompareParam,
  RETROSPECTIVE_ONBOARDING_STEPS,
  retrospectiveVoteEra,
  type RetrospectiveDatasetInput,
  type RetrospectiveProgressRow,
} from './retrospective';
import { getRetrospectiveAvailability, RETROSPECTIVE_FEATURE_END_ISO } from './retrospective-feature';
import { createDemoRetrospectiveInput } from './retrospective-demo';
import type { Profile } from './types';

const profiles: Profile[] = ['me', 'ana', 'bob', 'cid'].map(id => ({ id, name: id, avatar_url: null }));
const game = (id: string, duration = 10) => ({ id, title: id.toUpperCase(), duration_hours: duration, image_url: `https://img/${id}.jpg`, description: null });
const progress = (user_id: string, game_id: string, status: RetrospectiveProgressRow['status'], rating: number | null = null): RetrospectiveProgressRow => ({
  user_id, game_id, status, rating, rating_details: null,
});

function emptyInput(overrides: Partial<RetrospectiveDatasetInput> = {}): RetrospectiveDatasetInput {
  return {
    year: 2026,
    viewerUserId: 'me',
    availableYears: [2026],
    cycles: [],
    games: [],
    profiles,
    progressSnapshots: [],
    liveProgress: [],
    rankingSnapshots: [],
    votes: [],
    comments: [],
    reactions: [],
    cycleEvents: [],
    rewards: [],
    favorites: [],
    gotyCategories: [],
    gotyPicks: [],
    noteSnapshots: [],
    notes: [],
    rewardGrants: [],
    ...overrides,
  };
}

const demo = buildRetrospectiveYear(createDemoRetrospectiveInput(2026, 'demo-user'));

test('builds the 2026 launch year as a partial year of five stages', () => {
  assert.equal(demo.year, 2026);
  assert.deepEqual(demo.availableYears, [2026]);
  assert.deepEqual(demo.stages.map(stage => [stage.index, stage.month, stage.game.id, stage.status]), [
    [0, '2026-07', 'celeste', 'closed'],
    [1, '2026-08', 'outer-wilds', 'closed'],
    [2, '2026-09', 'hades', 'closed'],
    [3, '2026-10', 'hollow-knight', 'closed'],
    [4, '2026-11', 'balatro', 'active'],
  ]);
  assert.equal(demo.firstMonth, '2026-07');
  assert.equal(demo.lastMonth, '2026-11');
  assert.equal(demo.isPartialYear, true);
  assert.equal(demo.stages[0].label, 'Julho de 2026');
  assert.equal(demo.stages[0].shortMonth, 'Jul');
  assert.equal(demo.totalFinishes, 16);
  assert.equal(demo.totalEstimatedHours, 284);
  assert.equal(demo.totalComments, 30);
  assert.equal(demo.totalReactions, 19);
  assert.equal(demo.totalVotes, 34);
  for (const stage of demo.stages) {
    assert.ok(demoGames.some(item => item.id === stage.game.id && item.image_url === stage.game.image_url));
  }
});

test('demo data carries rewards, the game change and runner-ups', () => {
  assert.deepEqual(demo.stages.map(stage => stage.reward?.theme_id ?? null), ['luminous-grove', 'cosmic-campfire', null, null, null]);
  assert.equal(demo.stages[0].reward?.name, 'Bosque Luminoso');
  assert.equal(demo.stages[1].reward?.name, 'Fogueira Cósmica');
  assert.deepEqual(demo.stages.map(stage => stage.gameChange), [null, null, { previousTitle: 'Dredge' }, null, null]);
  assert.deepEqual(demo.stages.map(stage => stage.runnerUpTitle), ['Tunic', 'Inscryption', 'Dredge', 'Sea of Stars', 'Animal Well']);
});

test('an empty year has no stages, highlights or leaders but keeps every member', () => {
  const year = buildRetrospectiveYear(emptyInput({ year: 2025, availableYears: [2026, 2025, 2026] }));
  assert.deepEqual(year.availableYears, [2025, 2026]);
  assert.deepEqual(year.stages, []);
  assert.equal(year.firstMonth, null);
  assert.equal(year.lastMonth, null);
  assert.equal(year.isPartialYear, true);
  assert.deepEqual(year.highlights, []);
  assert.deepEqual(year.criteriaLeaders, []);
  assert.equal(year.totalVotes, 0);
  assert.deepEqual(Object.keys(year.personalByUserId), ['me', 'ana', 'bob', 'cid']);
  assert.equal(year.personalByUserId.me.totalCycles, 0);
  assert.equal(year.personalByUserId.me.privateNotesCount, 0);
  assert.equal(year.personalByUserId.ana.privateNotesCount, null);
});

test('ignores cycles and votes outside the requested year', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a'), game('b')],
    cycles: [
      { month: '2025-12', game_id: 'a', status: 'closed', started_at: null, closed_at: null },
      { month: '2026-01', game_id: 'b', status: 'closed', started_at: null, closed_at: null },
    ],
    votes: [
      { user_id: 'me', game_id: 'a', vote_month: '2025-12', choice: 'would_play', reason: null },
      { user_id: 'me', game_id: 'b', vote_month: '2026-01', choice: 'would_play', reason: null },
    ],
  }));
  assert.deepEqual(year.stages.map(stage => stage.month), ['2026-01']);
  assert.equal(year.totalVotes, 1);
});

test('a full year of closed cycles is not partial', () => {
  const months = Array.from({ length: 12 }, (_, index) => `2026-${String(index + 1).padStart(2, '0')}`);
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a')],
    cycles: months.map(month => ({ month, game_id: 'a', status: 'closed' as const, started_at: null, closed_at: null })),
  }));
  assert.equal(year.stages.length, 12);
  assert.equal(year.isPartialYear, false);
});

test('places any count of stages from 1 to 12 on balanced serpentine rows', () => {
  const expectedRows: Record<number, number[]> = {
    1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [3, 2, 2], 8: [3, 3, 2], 9: [3, 3, 3], 10: [4, 3, 3], 11: [4, 4, 3], 12: [4, 4, 4],
  };
  for (let count = 1; count <= 12; count += 1) {
    const points = computeRetrospectiveMapPoints(count);
    assert.equal(points.length, count);
    for (const point of points) {
      assert.ok(point.x > 0 && point.x < 100 && point.y > 0 && point.y < 100);
    }
    const rows = [...new Set(points.map(point => point.y))];
    assert.deepEqual(rows.map(y => points.filter(point => point.y === y).length), expectedRows[count]);
    assert.equal(new Set(points.map(point => `${point.x},${point.y}`)).size, count);
    rows.forEach((y, row) => {
      const xs = points.filter(point => point.y === y).map(point => point.x);
      const sorted = [...xs].sort((left, right) => left - right);
      assert.deepEqual(xs, row % 2 === 0 ? sorted : sorted.reverse());
      const center = (Math.min(...xs) + Math.max(...xs)) / 2;
      assert.ok(Math.abs(center - 50) < 0.01);
    });
  }
  assert.deepEqual(computeRetrospectiveMapPoints(1), [{ x: 50, y: 50 }]);
  assert.deepEqual(computeRetrospectiveMapPoints(5), [
    { x: 16.67, y: 25 }, { x: 50, y: 25 }, { x: 83.33, y: 25 }, { x: 66.67, y: 75 }, { x: 33.33, y: 75 },
  ]);
  assert.deepEqual(computeRetrospectiveMapPoints(0), []);
  assert.equal(computeRetrospectiveMapPoints(20).length, 12);
});

test('vote era follows the month and is promoted by the vote data', () => {
  assert.equal(retrospectiveVoteEra('2026-07'), 'legacy');
  assert.equal(retrospectiveVoteEra('2026-08'), 'binary');
  assert.equal(retrospectiveVoteEra('2026-10'), 'binary');
  assert.equal(retrospectiveVoteEra('2026-11'), 'ternary');
  assert.equal(retrospectiveVoteEra('2027-03'), 'ternary');
  assert.equal(retrospectiveVoteEra('2026-07', { would_play: 2, neutral: 0, would_not_play: 1 }), 'binary');
  assert.equal(retrospectiveVoteEra('2026-09', { would_play: 2, neutral: 1, would_not_play: 0 }), 'ternary');
  assert.deepEqual(demo.stages.map(stage => stage.voteEra), ['legacy', 'binary', 'binary', 'binary', 'ternary']);
  assert.deepEqual(demo.stages[4].voteCounts, { would_play: 3, neutral: 2, would_not_play: 0 });
  assert.equal(demo.stages[4].voteTotal, 5);
});

test('vote counts come from the ranking snapshot and fall back to vote rows', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a'), game('b'), game('c')],
    cycles: [
      { month: '2026-08', game_id: 'a', status: 'closed', started_at: null, closed_at: null },
      { month: '2026-09', game_id: 'b', status: 'closed', started_at: null, closed_at: null },
    ],
    rankingSnapshots: [
      { target_month: '2026-08', game_id: 'c', position: 2, vote_count: 1, voter_ids: ['bob'], would_play_count: 1, neutral_count: 0, would_not_play_count: 0, would_play_user_ids: ['bob'], neutral_user_ids: [], would_not_play_user_ids: [] },
      { target_month: '2026-08', game_id: 'a', position: 1, vote_count: 3, voter_ids: ['me', 'ana', 'cid'], would_play_count: 2, neutral_count: 0, would_not_play_count: 1, would_play_user_ids: ['me', 'ana'], neutral_user_ids: [], would_not_play_user_ids: ['cid'] },
    ],
    votes: [
      { user_id: 'me', game_id: 'b', vote_month: '2026-09', choice: 'would_not_play', reason: 'cannot_run' },
      { user_id: 'ana', game_id: 'b', vote_month: '2026-09', choice: 'would_play', reason: null },
    ],
  }));
  const [august, september] = year.stages;
  assert.deepEqual(august.voteCounts, { would_play: 2, neutral: 0, would_not_play: 1 });
  assert.equal(august.runnerUpTitle, 'C');
  assert.deepEqual(september.voteCounts, { would_play: 1, neutral: 0, would_not_play: 1 });
  assert.equal(september.runnerUpTitle, null);
  assert.deepEqual(year.personalByUserId.cid.stages.map(stage => stage.myVote), ['would_not_play', null]);
  assert.deepEqual(year.personalByUserId.me.stages.map(stage => [stage.myVote, stage.myVoteReason]), [['would_play', null], ['would_not_play', 'cannot_run']]);
});

test('legacy snapshots without choice arrays count voter ids as would play', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a')],
    cycles: [{ month: '2026-07', game_id: 'a', status: 'closed', started_at: null, closed_at: null }],
    rankingSnapshots: [{ target_month: '2026-07', game_id: 'a', position: 1, vote_count: 2, voter_ids: ['me', 'bob'], would_play_count: 2, neutral_count: 0, would_not_play_count: 0, would_play_user_ids: [], neutral_user_ids: [], would_not_play_user_ids: [] }],
  }));
  assert.equal(year.personalByUserId.me.stages[0].myVote, 'would_play');
  assert.equal(year.personalByUserId.ana.stages[0].myVote, null);
  assert.equal(year.personalByUserId.me.votedWinnerCount, 1);
});

test('closed cycles read frozen snapshots and active or unsnapshotted cycles read live progress', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a'), game('b'), game('c')],
    cycles: [
      { month: '2026-07', game_id: 'a', status: 'closed', started_at: null, closed_at: null },
      { month: '2026-08', game_id: 'b', status: 'closed', started_at: null, closed_at: null },
      { month: '2026-09', game_id: 'c', status: 'active', started_at: null, closed_at: null },
    ],
    progressSnapshots: [
      { ...progress('me', 'b', 'finished', 7), cycle_month: '2026-08' },
      { ...progress('ana', 'b', 'started'), cycle_month: '2026-08' },
      { ...progress('me', 'c', 'finished', 1), cycle_month: '2026-09' },
    ],
    liveProgress: [
      progress('me', 'a', 'finished', 8),
      progress('me', 'b', 'finished', 10),
      progress('ana', 'b', 'finished', 10),
      progress('me', 'c', 'started'),
    ],
  }));
  const [early, snapshotted, active] = year.stages;
  assert.deepEqual(early.members.map(member => [member.profile.id, member.status, member.rating]), [
    ['me', 'finished', 8], ['ana', 'not_started', null], ['bob', 'not_started', null], ['cid', 'not_started', null],
  ]);
  assert.deepEqual(snapshotted.members.slice(0, 2).map(member => [member.status, member.rating]), [['finished', 7], ['started', null]]);
  assert.equal(snapshotted.finishersCount, 1);
  assert.equal(snapshotted.startedCount, 1);
  assert.equal(snapshotted.completionRatio, 0.25);
  assert.equal(active.members[0].status, 'started');
  assert.equal(active.members[0].rating, null);
});

test('private data is filled only for the viewer and nulled for everyone else', () => {
  for (const [userId, summary] of Object.entries(demo.personalByUserId)) {
    if (userId === 'demo-user') continue;
    assert.equal(summary.isSelf, false);
    assert.equal(summary.privateNotesCount, null);
    assert.equal(summary.privateRewardsUnlocked, null);
    assert.ok(summary.stages.every(stage => stage.notesCount === null));
  }
  const me = demo.personalByUserId['demo-user'];
  assert.equal(me.isSelf, true);
  assert.deepEqual(me.stages.map(stage => stage.notesCount), [1, 2, 1, 0, 2]);
  assert.equal(me.privateNotesCount, 6);
  assert.deepEqual(me.privateRewardsUnlocked, [
    { id: 'demo-retro-reward-ori', name: 'Bosque Luminoso', theme_id: 'luminous-grove', club_month: '2026-07' },
    { id: 'demo-retro-reward-cosmic', name: 'Fogueira Cósmica', theme_id: 'cosmic-campfire', club_month: '2026-08' },
  ]);
});

test('private rows of other members never leak even when present in the input', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a')],
    cycles: [{ month: '2026-08', game_id: 'a', status: 'active', started_at: null, closed_at: null }],
    rewards: [{ id: 'r1', club_month: '2026-08', code: 'c', name: 'Tema', description: null, theme_id: 'ori' }],
    notes: [{ id: 'n1', user_id: 'ana', game_id: 'a' }],
    rewardGrants: [{ reward_id: 'r1', user_id: 'ana', granted_at: '2026-08-31T00:00:00.000Z' }],
  }));
  assert.equal(year.personalByUserId.me.privateNotesCount, 0);
  assert.deepEqual(year.personalByUserId.me.privateRewardsUnlocked, []);
  assert.equal(year.personalByUserId.ana.privateNotesCount, null);
  assert.equal(year.personalByUserId.ana.privateRewardsUnlocked, null);
});

test('highlights pick the strongest stage for each kind', () => {
  assert.deepEqual(demo.highlights.map(highlight => [highlight.kind, highlight.month, highlight.valueLabel, highlight.detail]), [
    ['top_rated', '2026-10', '9,5', 'Média de 2 notas'],
    ['most_divisive', '2026-09', '±1,9', 'Notas de 4,0 a 9,0'],
    ['most_discussed', '2026-09', '12 comentários', '7 reações'],
    ['most_completed', '2026-09', '100%', '5 de 5 membros zeraram'],
    ['longest_wall', '2026-10', '3 pararam no meio', 'Começaram e não zeraram Hollow Knight'],
    ['game_changed', '2026-09', 'Dredge → Hades', 'Dredge saiu da rota e Hades assumiu o ciclo'],
  ]);
  assert.equal(demo.highlights[0].coverUrl, demoGames.find(item => item.id === 'hollow-knight')?.image_url);
  assert.equal(demo.highlights[0].gameId, 'hollow-knight');
});

test('highlights without enough data are omitted', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a'), game('b')],
    cycles: [{ month: '2026-08', game_id: 'a', status: 'closed', started_at: null, closed_at: null }],
    liveProgress: [progress('me', 'a', 'finished', 9), progress('ana', 'a', 'finished', 3)],
    cycleEvents: [
      { cycle_month: '2026-08', action: 'game_changed', game_id: 'a', previous_game_id: 'b', reverted_at: '2026-08-02T00:00:00.000Z', created_at: '2026-08-01T00:00:00.000Z' },
      { cycle_month: '2026-08', action: 'created', game_id: 'a', previous_game_id: null, reverted_at: null, created_at: '2026-08-01T00:00:00.000Z' },
    ],
  }));
  assert.deepEqual(year.highlights.map(highlight => highlight.kind), ['top_rated', 'most_completed']);
  assert.equal(year.stages[0].gameChange, null);
});

test('a game change without a known previous game still marks the detour', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a')],
    cycles: [{ month: '2026-08', game_id: 'a', status: 'closed', started_at: null, closed_at: null }],
    cycleEvents: [{ cycle_month: '2026-08', action: 'game_changed', game_id: 'a', previous_game_id: null, reverted_at: null, created_at: '2026-08-01T00:00:00.000Z' }],
  }));
  assert.deepEqual(year.stages[0].gameChange, { previousTitle: null });
  assert.deepEqual(year.highlights.map(highlight => [highlight.kind, highlight.valueLabel, highlight.detail]), [['game_changed', 'A', 'O jogo do ciclo foi trocado']]);
});

test('criteria leaders pick the best detailed average per criterion', () => {
  assert.deepEqual(demo.criteriaLeaders, [
    { criterion: 'graphics', month: '2026-09', gameTitle: 'Hades', average: 9.5 },
    { criterion: 'gameplay', month: '2026-11', gameTitle: 'Balatro', average: 10 },
    { criterion: 'story', month: '2026-08', gameTitle: 'Outer Wilds', average: 10 },
    { criterion: 'music', month: '2026-10', gameTitle: 'Hollow Knight', average: 10 },
    { criterion: 'fun', month: '2026-11', gameTitle: 'Balatro', average: 10 },
  ]);
  assert.deepEqual(demo.stages[1].criteriaAverages, { graphics: 8.67, gameplay: 9, story: 10, music: 9.67, fun: 9.67 });
  assert.equal(demo.stages[1].detailedRatingsCount, 3);
  assert.equal(demo.stages[0].detailedRatingsCount, 0);
});

test('stage aggregates ratings, comments and reactions', () => {
  const hades = demo.stages[2];
  assert.equal(hades.averageRating, 7.2);
  assert.equal(hades.ratingStdDev, 1.94);
  assert.equal(hades.commentsCount, 12);
  assert.equal(hades.reactionsCount, 7);
  assert.deepEqual(hades.topReaction, { emoji: '🔥', count: 3 });
  assert.deepEqual(demo.stages[3].members.map(member => member.favorite), [false, true, false, false, false]);
});

test('affinity finds a taste twin and a different taste nemesis', () => {
  const me = demo.personalByUserId['demo-user'];
  assert.equal(me.tasteTwin?.profile.id, 'luiza');
  assert.deepEqual({ ...me.tasteTwin, profile: undefined, sharedGames: undefined }, { profile: undefined, sharedGames: undefined, affinityPercent: 95, commonGames: 2, meanDelta: 0.5 });
  assert.equal(me.tasteNemesis?.profile.id, 'leo');
  assert.deepEqual({ ...me.tasteNemesis, profile: undefined, sharedGames: undefined }, { profile: undefined, sharedGames: undefined, affinityPercent: 73, commonGames: 3, meanDelta: 2.67 });
});

test('affinity lists every shared rated game with both ratings, in month order', () => {
  const me = demo.personalByUserId['demo-user'];
  assert.deepEqual(me.tasteNemesis?.sharedGames.map(game => [game.month, game.gameId, game.gameTitle, game.leftRating, game.rightRating, game.delta, game.absDelta]), [
    ['2026-08', 'outer-wilds', 'Outer Wilds', 10, 7, 3, 3],
    ['2026-09', 'hades', 'Hades', 8, 4, 4, 4],
    ['2026-11', 'balatro', 'Balatro', 9, 8, 1, 1],
  ]);
  assert.equal(me.tasteNemesis?.sharedGames[0].coverUrl, demoGames.find(item => item.id === 'outer-wilds')?.image_url);
  assert.deepEqual(me.tasteTwin?.sharedGames.map(game => [game.gameId, game.delta]), [['outer-wilds', 0], ['hades', -1]]);
});

test('every qualified peer is ranked and matches the pairwise affinity exactly', () => {
  const me = demo.personalByUserId['demo-user'];
  assert.deepEqual(me.affinities.map(affinity => [affinity.profile.id, affinity.affinityPercent]), [['luiza', 95], ['bia', 90], ['caio', 85], ['leo', 73]]);
  assert.equal(me.tasteTwin, me.affinities[0]);
  assert.equal(me.tasteNemesis, me.affinities[me.affinities.length - 1]);
  for (const affinity of me.affinities) {
    assert.deepEqual(computeRetrospectivePairAffinity(me, demo.personalByUserId[affinity.profile.id]), affinity);
  }
});

test('pairwise affinity orders shared games by month whatever the stage order', () => {
  const me = demo.personalByUserId['demo-user'];
  const leo = demo.personalByUserId.leo;
  const shuffled = computeRetrospectivePairAffinity({ stages: [...me.stages].reverse() }, leo);
  assert.deepEqual(shuffled?.sharedGames.map(game => game.month), ['2026-08', '2026-09', '2026-11']);
});

test('affinity needs two rated games in common and two candidates for a nemesis', () => {
  const year = buildRetrospectiveYear(emptyInput({
    games: [game('a'), game('b')],
    cycles: [
      { month: '2026-08', game_id: 'a', status: 'closed', started_at: null, closed_at: null },
      { month: '2026-09', game_id: 'b', status: 'closed', started_at: null, closed_at: null },
    ],
    liveProgress: [
      progress('me', 'a', 'finished', 8), progress('me', 'b', 'finished', 6),
      progress('ana', 'a', 'finished', 7), progress('ana', 'b', 'finished', 6),
      progress('bob', 'a', 'finished', 2),
    ],
  }));
  assert.equal(year.personalByUserId.me.tasteTwin?.profile.id, 'ana');
  assert.equal(year.personalByUserId.me.tasteTwin?.affinityPercent, 95);
  assert.equal(year.personalByUserId.me.tasteNemesis, null);
  assert.deepEqual(year.personalByUserId.me.affinities.map(affinity => affinity.profile.id), ['ana']);
  assert.equal(year.personalByUserId.bob.tasteTwin, null);
  assert.deepEqual(year.personalByUserId.bob.affinities, []);
});

test('personal summary counts streaks, hours, votes, outliers and GOTY picks', () => {
  const me = demo.personalByUserId['demo-user'];
  assert.equal(me.finishedCount, 4);
  assert.equal(me.startedCount, 1);
  assert.equal(me.totalCycles, 5);
  assert.equal(me.longestStreak, 3);
  assert.equal(me.estimatedHours, 61);
  assert.equal(me.averageRating, 9);
  assert.equal(me.commentsCount, 7);
  assert.equal(me.favoritesCount, 2);
  assert.deepEqual(me.voteCounts, { would_play: 5, neutral: 1, would_not_play: 2 });
  assert.equal(me.votedWinnerCount, 5);
  assert.deepEqual(me.biggestOutlier, { month: '2026-08', gameTitle: 'Outer Wilds', myRating: 10, clubAverage: 9, delta: 1 });
  assert.deepEqual(me.gotyPersonalPicks.map(pick => [pick.categoryName, pick.gameId, pick.gameTitle]), [['Meu GOTY', 'outer-wilds', 'Outer Wilds'], ['Melhor narrativa', 'hades', 'Hades']]);
  assert.deepEqual(me.stages.map(stage => stage.ratingDelta), [0, 1, 0.8, null, 0.5]);
  assert.equal(demo.personalByUserId.bia.longestStreak, 4);
  assert.deepEqual(demo.personalByUserId.leo.biggestOutlier, { month: '2026-09', gameTitle: 'Hades', myRating: 4, clubAverage: 7.2, delta: -3.2 });
});

test('the demo dataset maps the self slot to a viewer outside the demo profiles', () => {
  const year = buildRetrospectiveYear(createDemoRetrospectiveInput(2026, 'someone-else'));
  assert.ok(year.personalByUserId['someone-else'].isSelf);
  assert.equal(year.personalByUserId['someone-else'].privateNotesCount, 6);
  assert.equal(year.personalByUserId['demo-user'], undefined);
  assert.deepEqual(buildRetrospectiveYear(createDemoRetrospectiveInput(2025, 'demo-user')).stages, []);
});

test('building is deterministic', () => {
  assert.deepEqual(buildRetrospectiveYear(createDemoRetrospectiveInput(2026, 'demo-user')), demo);
});

test('the retrospective stays open until the end of 31 January 2027 in São Paulo', () => {
  const at = (iso: string) => getRetrospectiveAvailability(new Date(iso));
  assert.deepEqual(at('2026-11-29T12:00:00.000Z'), {
    active: true,
    year: 2026,
    endsAt: RETROSPECTIVE_FEATURE_END_ISO,
    endsLabel: '31 de janeiro de 2027',
    daysRemaining: 64,
  });
  assert.equal(at('2027-01-31T12:00:00.000-03:00').daysRemaining, 1);
  assert.deepEqual([at('2027-01-31T23:59:59.000-03:00').active, at('2027-01-31T23:59:59.000-03:00').daysRemaining], [true, 1]);
  assert.deepEqual([at(RETROSPECTIVE_FEATURE_END_ISO).active, at(RETROSPECTIVE_FEATURE_END_ISO).daysRemaining], [true, 1]);
  assert.deepEqual([at('2027-02-01T00:00:00.000-03:00').active, at('2027-02-01T00:00:00.000-03:00').daysRemaining], [false, 0]);
  assert.equal(at('2027-06-01T00:00:00.000Z').active, false);
  assert.equal(RETROSPECTIVE_FEATURE_END_ISO, '2027-02-01T02:59:59.999Z');
});

test('onboarding explains the map, the comparison and the public window', () => {
  assert.deepEqual(RETROSPECTIVE_ONBOARDING_STEPS.map(step => step.id), ['map', 'compare', 'public']);
  for (const step of RETROSPECTIVE_ONBOARDING_STEPS) {
    assert.ok(step.title.length > 0 && step.body.length > 0);
  }
  const [map, compare, publicStep] = RETROSPECTIVE_ONBOARDING_STEPS;
  assert.match(map.body, /Mapa-Múndi/);
  assert.match(compare.body, /média do clube/);
  assert.match(compare.body, /qualquer membro/);
  assert.match(publicStep.body, /anotações privadas nunca aparecem/);
  assert.match(publicStep.body, /31 de janeiro de 2027/);
});

test('the compare param picks the club, another member or nothing', () => {
  assert.deepEqual(parseRetrospectiveCompareParam('clube', 'me'), { kind: 'club' });
  assert.deepEqual(parseRetrospectiveCompareParam('club'), { kind: 'club' });
  assert.deepEqual(parseRetrospectiveCompareParam('ana', 'me'), { kind: 'member', memberId: 'ana' });
  assert.deepEqual(parseRetrospectiveCompareParam(' ana ', null), { kind: 'member', memberId: 'ana' });
  assert.deepEqual(parseRetrospectiveCompareParam('me', 'me'), { kind: 'none' });
  assert.deepEqual(parseRetrospectiveCompareParam('', 'me'), { kind: 'none' });
  assert.deepEqual(parseRetrospectiveCompareParam('   '), { kind: 'none' });
  assert.deepEqual(parseRetrospectiveCompareParam(null), { kind: 'none' });
  assert.deepEqual(parseRetrospectiveCompareParam(undefined, 'me'), { kind: 'none' });
});

const comparisonYear = buildRetrospectiveYear(emptyInput({
  games: [game('a', 10), game('b', 20)],
  cycles: [
    { month: '2026-08', game_id: 'a', status: 'closed', started_at: null, closed_at: null },
    { month: '2026-09', game_id: 'b', status: 'closed', started_at: null, closed_at: null },
  ],
  liveProgress: [
    { ...progress('me', 'a', 'finished', 8), rating_details: { story: 8 } },
    progress('me', 'b', 'finished', 6),
    { ...progress('ana', 'a', 'finished', 6), rating_details: { story: 6, fun: 7 } },
    progress('ana', 'b', 'finished', 9),
    progress('bob', 'a', 'finished', 10),
  ],
  comments: [
    { id: 'c1', user_id: 'me', game_id: 'a', club_month: '2026-08' },
    { id: 'c2', user_id: 'me', game_id: 'b', club_month: '2026-09' },
    { id: 'c3', user_id: 'bob', game_id: 'a', club_month: '2026-08' },
  ],
}));

test('club comparison sets a member against the averages of the whole club', () => {
  const me = comparisonYear.personalByUserId.me;
  assert.deepEqual(computeRetrospectiveClubComparison(comparisonYear, me), {
    memberCount: 4,
    clubAvgFinished: 1.25,
    clubAvgHours: 17.5,
    clubAvgComments: 0.75,
    clubAverageRating: 7.8,
    clubRatingsCount: 5,
    clubCriteriaAverages: { story: 7, fun: 7 },
    finishesRank: 1,
    finishesDelta: 0.75,
    hoursDelta: 12.5,
    ratingDelta: -0.8,
    stageComparisons: [
      {
        month: '2026-08', gameId: 'a', gameTitle: 'A', coverUrl: 'https://img/a.jpg',
        myStatus: 'finished', myRating: 8, clubFinishersCount: 3, clubMemberCount: 4, clubCompletionRatio: 0.75, clubAverageRating: 8, ratingDelta: 0,
      },
      {
        month: '2026-09', gameId: 'b', gameTitle: 'B', coverUrl: 'https://img/b.jpg',
        myStatus: 'finished', myRating: 6, clubFinishersCount: 2, clubMemberCount: 4, clubCompletionRatio: 0.5, clubAverageRating: 7.5, ratingDelta: -1.5,
      },
    ],
  });
});

test('club comparison ranks finishes with ties sharing a place and handles members without ratings', () => {
  const rank = (id: string) => computeRetrospectiveClubComparison(comparisonYear, comparisonYear.personalByUserId[id]);
  assert.deepEqual(['me', 'ana', 'bob', 'cid'].map(id => rank(id).finishesRank), [1, 1, 3, 4]);
  const cid = rank('cid');
  assert.equal(cid.ratingDelta, null);
  assert.equal(cid.finishesDelta, -1.25);
  assert.deepEqual(cid.stageComparisons.map(stage => [stage.myStatus, stage.myRating, stage.ratingDelta]), [['not_started', null, null], ['not_started', null, null]]);

  const empty = buildRetrospectiveYear(emptyInput({ profiles: [] }));
  const nobody = { ...comparisonYear.personalByUserId.cid, stages: [] };
  assert.deepEqual(computeRetrospectiveClubComparison(empty, nobody), {
    memberCount: 0,
    clubAvgFinished: 0,
    clubAvgHours: 0,
    clubAvgComments: 0,
    clubAverageRating: null,
    clubRatingsCount: 0,
    clubCriteriaAverages: {},
    finishesRank: 1,
    finishesDelta: 0,
    hoursDelta: 0,
    ratingDelta: null,
    stageComparisons: [],
  });
});

test('member comparison lines up both journeys game by game', () => {
  const { me, ana, bob } = comparisonYear.personalByUserId;
  const withAna = computeRetrospectiveMemberComparison(me, ana);
  assert.equal(withAna.left.id, 'me');
  assert.equal(withAna.right.id, 'ana');
  assert.deepEqual(withAna.affinity, computeRetrospectivePairAffinity(me, ana));
  assert.equal(withAna.affinity?.affinityPercent, 75);
  assert.deepEqual(withAna.affinity?.sharedGames.map(game => [game.gameId, game.leftRating, game.rightRating, game.delta]), [['a', 8, 6, 2], ['b', 6, 9, -3]]);
  assert.deepEqual([withAna.bothFinishedCount, withAna.leftOnlyFinishedCount, withAna.rightOnlyFinishedCount], [2, 0, 0]);

  const withBob = computeRetrospectiveMemberComparison(me, bob);
  assert.equal(withBob.affinity, null);
  assert.deepEqual([withBob.bothFinishedCount, withBob.leftOnlyFinishedCount, withBob.rightOnlyFinishedCount], [1, 1, 0]);
  assert.deepEqual(withBob.stageComparisons, [
    { month: '2026-08', gameId: 'a', gameTitle: 'A', coverUrl: 'https://img/a.jpg', leftStatus: 'finished', rightStatus: 'finished', leftRating: 8, rightRating: 10, ratingDelta: -2 },
    { month: '2026-09', gameId: 'b', gameTitle: 'B', coverUrl: 'https://img/b.jpg', leftStatus: 'finished', rightStatus: 'not_started', leftRating: 6, rightRating: null, ratingDelta: null },
  ]);
  const reversed = computeRetrospectiveMemberComparison(bob, me);
  assert.deepEqual([reversed.bothFinishedCount, reversed.leftOnlyFinishedCount, reversed.rightOnlyFinishedCount], [1, 0, 1]);
});

test('a public read without a viewer exposes no private data at all', () => {
  const input = createDemoRetrospectiveInput(2026, null);
  assert.equal(input.viewerUserId, null);
  assert.deepEqual([input.noteSnapshots, input.notes, input.rewardGrants], [[], [], []]);
  const year = buildRetrospectiveYear(input);
  assert.deepEqual(year.stages.map(stage => stage.month), demo.stages.map(stage => stage.month));
  assert.deepEqual(year.stages, demo.stages);
  assert.ok(year.personalByUserId['demo-user']);
  for (const summary of Object.values(year.personalByUserId)) {
    assert.equal(summary.isSelf, false);
    assert.equal(summary.privateNotesCount, null);
    assert.equal(summary.privateRewardsUnlocked, null);
    assert.ok(summary.stages.every(stage => stage.notesCount === null));
  }

  const leaky = buildRetrospectiveYear(emptyInput({
    viewerUserId: null,
    games: [game('a')],
    cycles: [{ month: '2026-08', game_id: 'a', status: 'active', started_at: null, closed_at: null }],
    rewards: [{ id: 'r1', club_month: '2026-08', code: 'c', name: 'Tema', description: null, theme_id: 'ori' }],
    notes: [{ id: 'n1', user_id: 'me', game_id: 'a' }],
    noteSnapshots: [{ note_id: 'n2', user_id: 'me', game_id: 'a', cycle_month: '2026-08' }],
    rewardGrants: [{ reward_id: 'r1', user_id: 'me', granted_at: '2026-08-31T00:00:00.000Z' }],
  }));
  for (const summary of Object.values(leaky.personalByUserId)) {
    assert.deepEqual([summary.isSelf, summary.privateNotesCount, summary.privateRewardsUnlocked, summary.stages[0].notesCount], [false, null, null, null]);
  }
});
