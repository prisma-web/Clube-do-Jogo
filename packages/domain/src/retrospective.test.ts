import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import {
  buildRetrospectiveYear,
  computeRetrospectiveMapPoints,
  retrospectiveVoteEra,
  type RetrospectiveDatasetInput,
  type RetrospectiveProgressRow,
} from './retrospective';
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
  assert.deepEqual(demo.stages.map(stage => stage.reward?.theme_id ?? null), ['ori', 'cosmic-campfire', null, null, null]);
  assert.equal(demo.stages[0].reward?.name, 'Floresta de Nibel');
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
    { id: 'demo-retro-reward-ori', name: 'Floresta de Nibel', theme_id: 'ori', club_month: '2026-07' },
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
  assert.deepEqual({ ...me.tasteTwin, profile: undefined }, { profile: undefined, affinityPercent: 95, commonGames: 2, meanDelta: 0.5 });
  assert.equal(me.tasteNemesis?.profile.id, 'leo');
  assert.deepEqual({ ...me.tasteNemesis, profile: undefined }, { profile: undefined, affinityPercent: 73, commonGames: 3, meanDelta: 2.67 });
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
  assert.equal(year.personalByUserId.bob.tasteTwin, null);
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
  assert.deepEqual(me.gotyPersonalPicks.map(pick => [pick.categoryName, pick.gameTitle]), [['Meu GOTY', 'Outer Wilds'], ['Melhor narrativa', 'Hades']]);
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
