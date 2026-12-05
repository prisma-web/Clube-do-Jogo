import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { monthKey, rankingScore, shiftMonth } from '@clube-do-jogo/domain';
import { DataError, createDataClient } from './index';

const userId = 'demo-user';
const month = monthKey();

test('demo votes are mutable in memory and preserve the displayed month boundary', async () => {
  const client = createDataClient();
  const initial = await client.readRanking({ userId, isDemo: true, month });
  const item = initial.find(entry => !entry.votedByMe);
  assert.ok(item);

  await client.setVote({
    userId,
    isDemo: true,
    month,
    gameId: item.game.id,
    choice: 'would_not_play',
    reason: 'other',
    reasonText: 'Não quero jogar com o clube.',
  });
  const voted = (await client.readRanking({ userId, isDemo: true, month }))
    .find(entry => entry.game.id === item.game.id);
  assert.equal(voted?.myChoice, 'would_not_play');
  assert.equal(voted?.myReason, 'other');
  assert.equal(voted?.myReasonText, 'Não quero jogar com o clube.');
  assert.equal(voted?.choiceCounts.would_not_play, item.choiceCounts.would_not_play + 1);

  await client.setVote({ userId, isDemo: true, month, gameId: item.game.id, choice: null });
  const cleared = (await client.readRanking({ userId, isDemo: true, month }))
    .find(entry => entry.game.id === item.game.id);
  assert.equal(cleared?.myChoice, null);
  assert.equal(cleared?.choiceCounts.would_not_play, item.choiceCounts.would_not_play);
});

const clubId = '00000000-0000-4000-8000-0000000000c1';

function recordingVotesClient() {
  const calls: Array<[string, unknown?, unknown?]> = [];
  const makeQuery = () => {
    const query = {
      delete() {
        calls.push(['delete']);
        return query;
      },
      eq(column: string, value: unknown) {
        calls.push([column, value]);
        return query;
      },
      upsert(values: unknown, options: unknown) {
        calls.push(['upsert', values, options]);
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve: (value: { data: never[]; error: null }) => unknown) {
        return Promise.resolve(resolve({ data: [], error: null }));
      },
    };
    return query;
  };
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    from(table: string) {
      calls.push(['from', table]);
      return makeQuery();
    },
  } as unknown as DataSupabaseClient;
  return { calls, supabase };
}

test('real votes upsert one row per club, member, game and shifted vote month', async () => {
  const { calls, supabase } = recordingVotesClient();
  const client = createDataClient({ supabase, clubId });

  await client.setVote({
    userId,
    isDemo: false,
    month: '2026-12',
    gameId: demoGames[1].id,
    choice: 'would_not_play',
  });

  assert.deepEqual(calls, [
    ['from', 'votes'],
    ['upsert', {
      club_id: clubId,
      user_id: userId,
      game_id: demoGames[1].id,
      vote_month: '2027-01',
      choice: 'would_not_play',
      reason: null,
      reason_text: null,
    }, { onConflict: 'club_id,user_id,game_id,vote_month' }],
  ]);
});

test('removing a real vote deletes only the club row', async () => {
  const { calls, supabase } = recordingVotesClient();
  const client = createDataClient({ supabase, clubId });

  await client.setVote({ userId, isDemo: false, month: '2026-12', gameId: demoGames[1].id, choice: null });

  assert.deepEqual(calls, [
    ['from', 'votes'],
    ['delete'],
    ['club_id', clubId],
    ['user_id', userId],
    ['game_id', demoGames[1].id],
    ['vote_month', '2027-01'],
  ]);
});

test('club data needs an active club before touching the server', async () => {
  const { calls, supabase } = recordingVotesClient();
  const client = createDataClient({ supabase });
  await assert.rejects(
    client.setVote({ userId, isDemo: false, month: '2026-12', gameId: demoGames[1].id, choice: 'would_play' }),
    (error: unknown) => error instanceof DataError && /Escolha um clube/.test(error.message),
  );
  await assert.rejects(client.readCycles(false), /Escolha um clube/);
  await assert.rejects(client.readRanking({ userId, isDemo: false, month: '2026-12' }), /Escolha um clube/);
  assert.deepEqual(calls, []);
});

test('demo mutations keep the selected ranking formula', async () => {
  const client = createDataClient({ rankingFormula: 'legacy' });
  const item = (await client.readRanking({ userId, isDemo: true, month }))
    .find(entry => !entry.votedByMe);
  assert.ok(item);
  await client.setVote({ userId, isDemo: true, month, gameId: item.game.id, choice: 'would_play' });
  const updated = (await client.readRanking({ userId, isDemo: true, month }))
    .find(entry => entry.game.id === item.game.id);
  assert.equal(updated?.totalPoints, updated?.legacyTotalPoints);
});

test('demo library keeps a removed backlog game only while it is a favorite or has progress', async () => {
  const client = createDataClient();
  const backlogOnly = demoGames[2];
  const favorite = demoGames[1];
  const read = async () => (await client.readLibrary({ userId, profileId: userId, isDemo: true })).library;
  const before = await read();
  assert.equal(before.find(item => item.game.id === backlogOnly.id)?.favorite, false);
  assert.equal(before.find(item => item.game.id === favorite.id)?.favorite, true);

  await client.setBacklog({ userId, isDemo: true, gameId: backlogOnly.id, inBacklog: false });
  await client.setBacklog({ userId, isDemo: true, gameId: favorite.id, inBacklog: false });
  const after = await read();
  assert.equal(after.some(item => item.game.id === backlogOnly.id), false);
  const kept = after.find(item => item.game.id === favorite.id);
  assert.equal(kept?.inBacklog, false);
  assert.equal(kept?.favorite, true);
});

test('demo progress, backlog and favorites remain coherent after mutations', async () => {
  const client = createDataClient();
  const gameId = demoGames[10].id;

  await client.setProgress({ userId, isDemo: true, gameId, status: 'started' });
  let progress = await client.readProgress({ userId, isDemo: true, gameId, month });
  assert.equal(progress.find(entry => entry.user_id === userId)?.status, 'started');

  await client.setProgress({ userId, isDemo: true, gameId, status: 'finished' });
  progress = await client.readProgress({ userId, isDemo: true, gameId, month });
  const finished = progress.find(entry => entry.user_id === userId);
  assert.equal(finished?.status, 'finished');
  assert.ok(finished?.started_at);
  assert.ok(finished?.finished_at);

  await client.setBacklog({ userId, isDemo: true, gameId, inBacklog: true });
  await client.setFavorite({ userId, isDemo: true, gameId, favorite: true });
  let library = await client.readLibrary({ userId, profileId: userId, isDemo: true, voteMonth: shiftMonth(month, 1) });
  let entry = library.library.find(item => item.game.id === gameId);
  assert.equal(entry?.inBacklog, true);
  assert.equal(entry?.favorite, true);
  assert.equal(entry?.progress?.status, 'finished');

  await client.setBacklog({ userId, isDemo: true, gameId, inBacklog: false });
  await client.setFavorite({ userId, isDemo: true, gameId, favorite: false });
  library = await client.readLibrary({ userId, profileId: userId, isDemo: true });
  entry = library.library.find(item => item.game.id === gameId);
  assert.equal(entry?.inBacklog, false);
  assert.equal(entry?.favorite, false);
  assert.equal(entry?.progress?.status, 'finished');
});

test('historical demo mutations are rejected as read only', async () => {
  const client = createDataClient();
  await assert.rejects(
    client.setVote({ userId, isDemo: true, month, historical: true, gameId: demoGames[1].id, choice: 'would_play' }),
    (error: unknown) => error instanceof DataError && /somente leitura/i.test(error.message),
  );
  await assert.rejects(
    client.setProgress({ userId, isDemo: true, gameId: demoGames[1].id, historical: true, status: 'started' }),
    (error: unknown) => error instanceof DataError && /somente leitura/i.test(error.message),
  );
});

function tableClient(tables: Record<string, unknown[]>) {
  const writes: Array<{ table: string; op: string; values?: unknown; options?: unknown }> = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Function not found' } }),
    from(table: string) {
      const result = { data: tables[table] || [], error: null };
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        delete() {
          writes.push({ table, op: 'delete' });
          return query;
        },
        insert(values: unknown) {
          writes.push({ table, op: 'insert', values });
          return Promise.resolve({ data: null, error: null });
        },
        upsert(values: unknown, options: unknown) {
          writes.push({ table, op: 'upsert', values, options });
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve: (value: typeof result) => unknown) {
          return Promise.resolve(resolve(result));
        },
      };
      return query;
    },
  } as unknown as DataSupabaseClient;
  return { client: createDataClient({ supabase, clubId }), writes };
}

const liveGame = { ...demoGames[1], id: 'live-game' };
const neutralOnlyGame = { ...demoGames[2], id: 'neutral-only' };

function vote(user_id: string, game_id: string, choice: string, reason: string | null = null) {
  return { game_id, user_id, choice, reason, reason_text: null, created_at: '2026-11-20T10:00:00.000Z' };
}

test('live neutral votes count as answered, form their own group and score zero', async () => {
  const { client } = tableClient({
    votes: [
      vote('bia', liveGame.id, 'would_play'),
      vote('caio', liveGame.id, 'would_not_play', 'other'),
      vote(userId, liveGame.id, 'neutral'),
      vote('leo', liveGame.id, 'neutral'),
      vote('luiza', liveGame.id, 'unavailable'),
      vote('bia', neutralOnlyGame.id, 'neutral'),
    ],
    games: [liveGame, neutralOnlyGame],
    game_progress: [],
    backlogs: [],
    profiles: [{ id: 'bia', name: 'Bia', avatar_url: null }, { id: 'leo', name: 'Leo', avatar_url: null }],
  });

  const ranking = await client.readRanking({ userId, isDemo: false, month: '2026-11' });
  const live = ranking.find(entry => entry.game.id === liveGame.id);
  const neutralOnly = ranking.find(entry => entry.game.id === neutralOnlyGame.id);

  assert.deepEqual(live?.choiceCounts, { would_play: 1, neutral: 2, would_not_play: 1 });
  assert.deepEqual(live?.choiceProfiles.neutral.map(person => person.id), [userId, 'leo']);
  assert.equal(live?.myChoice, 'neutral');
  assert.equal(live?.votedByMe, true);
  assert.equal(live?.totalPoints, 0);
  assert.equal(live?.votesCount, 4);
  assert.deepEqual(live?.voters.map(person => person.id).sort(), ['bia', 'caio', 'demo-user', 'leo']);
  assert.equal(live?.legacyTotalPoints, rankingScore('legacy', liveGame, { would_play: 1, neutral: 0, would_not_play: 1 }, 0));
  assert.deepEqual(neutralOnly?.choiceCounts, { would_play: 0, neutral: 1, would_not_play: 0 });
  assert.equal(neutralOnly?.votedByMe, false);
  assert.equal(neutralOnly?.totalPoints, 0);
});

test('snapshot rows map neutral counts and ids, and older rows read as zero neutral', async () => {
  const snapshot = (game: typeof liveGame, extra: Record<string, unknown>) => ({
    game_id: game.id,
    vote_count: 3,
    completed_count: 0,
    voter_ids: ['bia', userId, 'leo'],
    completed_user_ids: [],
    playtime_points: 3,
    rating_multiplier: 0.8,
    total_points: 1,
    legacy_total_points: 4.8,
    games: game,
    ...extra,
  });
  const { client } = tableClient({
    ranking_snapshots: [
      snapshot(liveGame, {
        would_play_count: 1,
        neutral_count: 2,
        would_not_play_count: 0,
        would_play_user_ids: ['bia'],
        neutral_user_ids: [userId, 'leo'],
        would_not_play_user_ids: [],
      }),
      snapshot(neutralOnlyGame, { would_play_count: 1, would_not_play_count: 0, would_play_user_ids: ['bia'], would_not_play_user_ids: [] }),
    ],
    profiles: [{ id: 'bia', name: 'Bia', avatar_url: null }],
    backlogs: [],
  });

  const ranking = await client.readRanking({ userId, isDemo: false, month: '2026-10', historical: true });
  const frozen = ranking.find(entry => entry.game.id === liveGame.id);
  const older = ranking.find(entry => entry.game.id === neutralOnlyGame.id);

  assert.deepEqual(frozen?.choiceCounts, { would_play: 1, neutral: 2, would_not_play: 0 });
  assert.deepEqual(frozen?.choiceProfiles.neutral.map(person => person.id), [userId, 'leo']);
  assert.equal(frozen?.myChoice, 'neutral');
  assert.equal(frozen?.votedByMe, true);
  assert.equal(frozen?.totalPoints, 1);
  assert.deepEqual(older?.choiceCounts, { would_play: 1, neutral: 0, would_not_play: 0 });
  assert.deepEqual(older?.choiceProfiles.neutral, []);
  assert.equal(older?.votedByMe, false);
});

test('a neutral vote is stored as a row, not deleted', async () => {
  const { client, writes } = tableClient({});
  await client.setVote({ userId, isDemo: false, month: '2026-11', gameId: liveGame.id, choice: 'neutral', reason: 'other', reasonText: 'sem motivo' });

  assert.equal(writes.some(write => write.op === 'delete'), false);
  const stored = writes.find(write => write.table === 'votes');
  assert.deepEqual(stored, {
    table: 'votes',
    op: 'upsert',
    values: { club_id: clubId, user_id: userId, game_id: liveGame.id, vote_month: '2026-12', choice: 'neutral', reason: null, reason_text: null },
    options: { onConflict: 'club_id,user_id,game_id,vote_month' },
  });
});

test('demo neutral answers persist like other demo votes', async () => {
  const client = createDataClient();
  const item = (await client.readRanking({ userId, isDemo: true, month })).find(entry => !entry.votedByMe);
  assert.ok(item);

  await client.setVote({ userId, isDemo: true, month, gameId: item.game.id, choice: 'neutral', reason: 'other', reasonText: 'ignorado' });
  const neutral = (await client.readRanking({ userId, isDemo: true, month })).find(entry => entry.game.id === item.game.id);

  assert.equal(neutral?.myChoice, 'neutral');
  assert.equal(neutral?.votedByMe, true);
  assert.equal(neutral?.myReason, null);
  assert.equal(neutral?.choiceCounts.neutral, item.choiceCounts.neutral + 1);
  assert.equal(neutral?.totalPoints, item.totalPoints);
  assert.ok(neutral?.choiceProfiles.neutral.some(person => person.id === userId));
  assert.ok((await client.readLibrary({ userId, profileId: userId, isDemo: true })).votedGameIds.includes(item.game.id));
});

test('clearing a live vote deletes the row for the shifted vote month', async () => {
  const { client, writes } = tableClient({});
  await client.setVote({ userId, isDemo: false, month: '2026-11', gameId: liveGame.id, choice: null });
  assert.deepEqual(writes.map(write => write.op), ['delete']);
});

test('searchGames calls /api/search with the trimmed query and keeps valid games', async () => {
  const requests: string[] = [];
  const client = createDataClient({
    api: {
      async request(path: string) {
        requests.push(path);
        return new Response(JSON.stringify([liveGame, liveGame, { id: 3 }, null, neutralOnlyGame]), { status: 200 });
      },
    },
  });
  const games = await client.searchGames({ userId, isDemo: false, query: '  Hades II ' });
  assert.deepEqual(requests, ['/api/search?q=Hades+II']);
  assert.deepEqual(games.map(game => game.id), [liveGame.id, neutralOnlyGame.id]);
});

test('searchGames returns nothing for a blank query without calling the API', async () => {
  let called = false;
  const client = createDataClient({ api: { async request() { called = true; return new Response('[]'); } } });
  assert.deepEqual(await client.searchGames({ userId, isDemo: false, query: '   ' }), []);
  assert.equal(called, false);
});

test('searchGames falls back to demo titles in demo mode', async () => {
  const client = createDataClient();
  const target = demoGames[1];
  const games = await client.searchGames({ userId, isDemo: true, query: target.title.slice(0, 4).toUpperCase() });
  assert.ok(games.some(game => game.id === target.id));
  assert.ok(games.every(game => game.title.toLocaleLowerCase('pt-BR').includes(target.title.slice(0, 4).toLocaleLowerCase('pt-BR'))));
  assert.deepEqual(await client.searchGames({ userId, isDemo: true, query: 'zzzz-nada' }), []);
});

test('searchGames surfaces API errors as DataError', async () => {
  const client = createDataClient({
    api: { async request() { return new Response(JSON.stringify({ error: 'Não autorizado.' }), { status: 401 }); } },
  });
  await assert.rejects(
    client.searchGames({ userId, isDemo: false, query: 'zelda' }),
    (error: unknown) => error instanceof DataError,
  );
});

test('demo closed months read their own game, progress and closing summary', async () => {
  const client = createDataClient();
  const { cycles, activeMonth } = await client.readCycles(true);
  const closedMonth = shiftMonth(activeMonth, -1);
  const closed = cycles.find(cycle => cycle.month === closedMonth);
  assert.equal(closed?.status, 'closed');
  assert.equal(closed?.game?.id, 'outer-wilds');

  const historical = await client.readProgress({ userId, isDemo: true, gameId: 'outer-wilds', month: closedMonth, historical: true });
  assert.equal(historical.filter(row => row.status === 'finished').length, 4);

  const closing = await client.readMonthClosing({ userId, isDemo: true, month: closedMonth });
  assert.equal(closing?.game.title, 'Outer Wilds');
  assert.equal(closing?.next?.game.id, 'hades');
  assert.equal(closing?.finishers.length, 4);
  assert.ok(closing?.highlight);
  assert.equal(await client.readMonthClosing({ userId, isDemo: true, month: activeMonth }), null);
});

test('live readMonthClosing reads snapshots, falls back to game_progress, and resolves skipped next months', async () => {
  const closedCycle = {
    month: '2026-08',
    game_id: demoGames[1].id,
    status: 'closed',
    started_at: '2026-08-01T03:00:00.000Z',
    closed_at: '2026-09-01T02:00:00.000Z',
    selected_by: 'admin',
    game: demoGames[1],
  };
  const nextCycle = {
    month: '2026-10',
    game_id: demoGames[0].id,
    status: 'active',
    started_at: '2026-10-01T03:00:00.000Z',
    closed_at: null,
    selected_by: 'admin',
    game: demoGames[0],
  };

  const { client: snapshotClient } = tableClient({
    club_cycles: [nextCycle, closedCycle],
    cycle_progress_snapshots: [{
      id: 's1',
      cycle_month: '2026-08',
      game_id: demoGames[1].id,
      user_id: userId,
      status: 'finished',
      rating: 9,
      started_at: '2026-08-02T15:00:00.000Z',
      finished_at: '2026-08-12T15:00:00.000Z',
      profile: { id: userId, name: 'Ana', avatar_url: null },
    }],
    club_comments: [{
      id: 'c1',
      user_id: userId,
      game_id: demoGames[1].id,
      club_month: '2026-08',
      parent_id: null,
      body: 'Ótimo',
      created_at: '2026-08-13T15:00:00.000Z',
      updated_at: '2026-08-13T15:00:00.000Z',
    }],
    comment_reactions: [
      { id: 'r1', comment_id: 'c1', user_id: 'p2', game_id: demoGames[1].id, club_month: '2026-08', emoji: '🔥' },
      { id: 'r2', comment_id: 'c1', user_id: 'p3', game_id: demoGames[1].id, club_month: '2026-08', emoji: '🔥' },
    ],
    profiles: [
      { id: userId, name: 'Ana', avatar_url: null, avatar_crop: null },
      { id: 'p2', name: 'Bruno', avatar_url: null, avatar_crop: null },
      { id: 'p3', name: 'Carla', avatar_url: null, avatar_crop: null },
    ],
  });

  const liveClosing = await snapshotClient.readMonthClosing({ userId, isDemo: false, month: '2026-08' });
  assert.equal(liveClosing?.finishers.length, 1);
  assert.equal(liveClosing?.next?.month, '2026-10');
  assert.equal(liveClosing?.next?.game.id, demoGames[0].id);
  assert.equal(liveClosing?.highlight?.count, 2);

  const { client: fallbackClient } = tableClient({
    club_cycles: [closedCycle],
    cycle_progress_snapshots: [],
    profiles: [{ id: userId, name: 'Ana', avatar_url: null, avatar_crop: null }],
    game_progress: [{
      id: 'gp1',
      user_id: userId,
      game_id: demoGames[1].id,
      status: 'finished',
      rating: 8,
      rating_mode: 'simple',
      rating_details: null,
      started_at: '2026-08-02T15:00:00.000Z',
      finished_at: '2026-08-10T15:00:00.000Z',
    }],
  });

  const fallbackClosing = await fallbackClient.readMonthClosing({ userId, isDemo: false, month: '2026-08' });
  assert.equal(fallbackClosing?.finishers.length, 1);
  assert.equal(fallbackClosing?.averageRating, 8);
  assert.equal(fallbackClosing?.next, null);
});

test('screenshots of several games come in one query, keyed by game, with an empty list for a game without them', async () => {
  const calls: unknown[][] = [];
  const supabase = {
    from(table: string) {
      calls.push(['from', table]);
      return {
        select(columns: string) {
          calls.push(['select', columns]);
          return {
            in(column: string, values: string[]) {
              calls.push(['in', column, values]);
              return Promise.resolve({ data: [{ id: 'a', screenshot_urls: ['https://cdn/a.jpg'] }, { id: 'b', screenshot_urls: null }], error: null });
            },
          };
        },
      };
    },
  } as unknown as DataSupabaseClient;
  const client = createDataClient({ supabase, clubId });
  const screenshots = await client.readGameScreenshots({ isDemo: false, gameIds: ['a', 'b', 'c', 'a', ''] });
  assert.deepEqual([...screenshots], [['a', ['https://cdn/a.jpg']], ['b', []], ['c', []]]);
  assert.deepEqual(calls, [['from', 'games'], ['select', 'id, screenshot_urls'], ['in', 'id', ['a', 'b', 'c']]]);
  assert.equal((await client.readGameScreenshots({ isDemo: false, gameIds: [] })).size, 0);
  assert.equal(calls.length, 3, 'no ids, no query');
});

test('demo screenshots come from the demo catalog', async () => {
  const client = createDataClient();
  const game = await client.readGame({ userId, isDemo: true, gameId: demoGames[1].id });
  assert.ok(game?.screenshot_urls?.length);
  const screenshots = await client.readGameScreenshots({ isDemo: true, gameIds: [game.id] });
  assert.deepEqual(screenshots.get(game.id), game.screenshot_urls);
});
