import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DataError, createDataClient, RetrospectiveDataClient } from './index';

type Step = [string, ...unknown[]];
type Call = { table: string; chain: Step[] };
type Result = { data?: unknown; error?: unknown };

function recorder(results: Record<string, Result> = {}) {
  const calls: Call[] = [];
  const supabase = {
    from(table: string) {
      const call: Call = { table, chain: [] };
      calls.push(call);
      const outcome = () => ({ data: results[table]?.data ?? null, error: results[table]?.error ?? null });
      const query: unknown = new Proxy({}, {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(outcome()).then(resolve, reject);
          }
          return (...args: unknown[]) => {
            call.chain.push([String(prop), ...args]);
            return query;
          };
        },
      });
      return query;
    },
    rpc: (name: string, args: unknown) => {
      calls.push({ table: name, chain: [['rpc', args]] });
      const found = results[name] ?? { error: { code: 'PGRST202' } };
      return Promise.resolve({ data: found.data ?? null, error: found.error ?? null });
    },
  } as unknown as SupabaseClient;
  return { client: createDataClient({ supabase, clubId: CLUB }), calls };
}

const CLUB = 'club-1';
const club = ['eq', 'club_id', CLUB];

function chainOf(calls: Call[], table: string): Step[][] {
  return calls.filter(call => call.table === table).map(call => call.chain);
}

const liveRows: Record<string, Result> = {
  club_memberships: { data: [{ user_id: 'u1' }, { user_id: 'u2' }] },
  goty_events: { data: { edition_year: 2026 } },
  club_cycles: {
    data: [
      { month: '2026-09', game_id: 'g-closed', status: 'closed', started_at: '2026-09-01T00:00:00Z', closed_at: '2026-09-30T00:00:00Z' },
      { month: '2026-10', game_id: 'g-active', status: 'active', started_at: '2026-10-01T00:00:00Z', closed_at: null },
    ],
  },
  profiles: { data: [{ id: 'u1', name: 'Eu', avatar_url: null }, { id: 'u2', name: 'Outra', avatar_url: null }] },
  cycle_progress_snapshots: {
    data: [
      { cycle_month: '2026-09', game_id: 'g-closed', user_id: 'u1', status: 'finished', rating: 9, rating_details: { story: 10, fun: 'x' } },
      { cycle_month: '2026-09', game_id: 'g-closed', user_id: 'u2', status: 'weird', rating: null, rating_details: null },
    ],
  },
  ranking_snapshots: {
    data: [
      { target_month: '2026-09', game_id: 'g-closed', position: 1, vote_count: 2, voter_ids: ['u1', 'u2'], would_play_count: 2, neutral_count: 0, would_not_play_count: 0, would_play_user_ids: ['u1', 'u2'], neutral_user_ids: [], would_not_play_user_ids: [] },
      { target_month: '2026-09', game_id: 'g-runner', position: 2, vote_count: 1, voter_ids: ['u2'], would_play_count: 1, neutral_count: 0, would_not_play_count: 0, would_play_user_ids: ['u2'], neutral_user_ids: [], would_not_play_user_ids: [] },
    ],
  },
  votes: {
    data: [
      { user_id: 'u1', game_id: 'g-active', vote_month: '2026-10', choice: 'neutral', reason: null },
      { user_id: 'u2', game_id: 'g-active', vote_month: '2026-10', choice: 'unavailable', reason: null },
      { user_id: 'u2', game_id: 'g-active', vote_month: '2026-10', choice: 'would_not_play', reason: 'legacy_reason' },
    ],
  },
  club_comments: { data: [{ id: 'c1', user_id: 'u2', game_id: 'g-active', club_month: '2026-10' }] },
  comment_reactions: { data: [{ comment_id: 'c1', user_id: 'u1', game_id: 'g-active', club_month: '2026-10', emoji: '🔥' }] },
  club_cycle_events: { data: [{ cycle_month: '2026-10', action: 'game_changed', game_id: 'g-active', previous_game_id: 'g-old', reverted_at: null, created_at: '2026-10-02T00:00:00Z' }] },
  club_rewards: { data: [{ id: 'r1', club_month: '2026-09', code: 'theme-ori', name: 'Floresta de Nibel', description: null, theme_id: 'ori' }] },
  goty_personal_categories: { data: [] },
  goty_personal_picks: { data: [{ user_id: 'u1', category_id: 'personal2026:meu-goty', game_id: null, game_title: 'Hades', game_image_url: null }] },
  cycle_note_snapshots: { data: [{ note_id: 'n1', cycle_month: '2026-09', game_id: 'g-closed', user_id: 'u1' }] },
  user_reward_grants: { data: [{ reward_id: 'r1', granted_at: '2026-09-30T00:00:00Z', user_id: 'u1' }] },
  games: {
    data: ['g-closed', 'g-active', 'g-runner', 'g-old'].map(id => ({ id, title: id, duration_hours: 10, image_url: null, description: null })),
  },
  game_progress: { data: [{ game_id: 'g-active', user_id: 'u2', status: 'finished', rating: 7, rating_details: null }] },
  favorite_games: { data: [{ user_id: 'u2', game_id: 'g-active' }] },
  game_notes: { data: [{ id: 'live-1', game_id: 'g-active', user_id: 'u1' }, { id: 'live-2', game_id: 'g-active', user_id: 'u1' }] },
};

test('demo mode serves the launch year without touching Supabase', async () => {
  const client = createDataClient();
  assert.ok(client.retrospective instanceof RetrospectiveDataClient);
  assert.deepEqual(await client.retrospective.readAvailableYears({ isDemo: true }), [2026]);
  const year = await client.retrospective.readYear({ userId: 'demo-user', year: 2026, isDemo: true });
  assert.deepEqual(year.stages.map(stage => stage.month), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  assert.equal(year.personalByUserId['demo-user'].isSelf, true);
  assert.equal(year.personalByUserId['demo-user'].privateNotesCount, 6);
  assert.equal(year.personalByUserId.bia.privateNotesCount, null);
  const empty = await client.retrospective.readYear({ userId: 'demo-user', year: 2025, isDemo: true });
  assert.deepEqual(empty.stages, []);
});

test('demo mode reflects profile edits made in the demo store', async () => {
  const client = createDataClient();
  client.demo.updateProfile('demo-user', { name: 'Nome Novo' });
  const year = await client.retrospective.readYear({ userId: 'demo-user', year: 2026, isDemo: true });
  assert.equal(year.personalByUserId['demo-user'].profile.name, 'Nome Novo');
  assert.equal(year.stages[0].members[0].profile.name, 'Nome Novo');
});

test('readAvailableYears lists distinct club years in order', async () => {
  const { client, calls } = recorder({ club_cycles: { data: [{ month: '2027-01' }, { month: '2026-07' }, { month: '2026-11' }] } });
  assert.deepEqual(await client.retrospective.readAvailableYears({ isDemo: false }), [2026, 2027]);
  assert.deepEqual(calls, [{ table: 'club_cycles', chain: [['select', 'month'], club] }]);
});

test('readYear scopes every query to the year and private tables to the viewer', async () => {
  const { client, calls } = recorder(liveRows);
  await client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });

  const range = (column: string) => [['gte', column, '2026-01'], ['lte', column, '2026-12']];
  const members = ['u1', 'u2'];
  assert.deepEqual(chainOf(calls, 'club_memberships'), [[['select', 'user_id'], club, ['eq', 'status', 'active']]]);
  assert.deepEqual(chainOf(calls, 'goty_events'), [[['select', 'edition_year'], club, ['eq', 'edition_year', 2026], ['maybeSingle']]]);
  assert.deepEqual(chainOf(calls, 'profiles'), [[['select', 'id, name, avatar_url, avatar_crop, bio, created_at'], ['in', 'id', members], ['order', 'name', { ascending: true }]]]);
  assert.deepEqual(chainOf(calls, 'club_cycles'), [
    [['select', 'month, game_id, status, started_at, closed_at'], club, ...range('month'), ['order', 'month', { ascending: true }]],
    [['select', 'month'], club],
  ]);
  assert.deepEqual(chainOf(calls, 'cycle_progress_snapshots'), [[['select', 'cycle_month, game_id, user_id, status, rating, rating_details'], club, ...range('cycle_month')]]);
  assert.deepEqual(chainOf(calls, 'votes'), [[['select', 'user_id, game_id, vote_month, choice, reason'], club, ...range('vote_month')]]);
  assert.deepEqual(chainOf(calls, 'club_comments'), [[['select', 'id, user_id, game_id, club_month'], club, ...range('club_month')]]);
  assert.deepEqual(chainOf(calls, 'comment_reactions'), [[['select', 'comment_id, user_id, game_id, club_month, emoji'], club, ...range('club_month')]]);
  assert.deepEqual(chainOf(calls, 'club_rewards'), [[['select', 'id, club_month, code, name, description, theme_id'], club, ...range('club_month')]]);
  assert.deepEqual(chainOf(calls, 'club_cycle_events'), [[
    ['select', 'cycle_month, action, game_id, previous_game_id, reverted_at, created_at'],
    club,
    ...range('cycle_month'),
    ['eq', 'action', 'game_changed'],
    ['is', 'reverted_at', null],
  ]]);
  assert.deepEqual(chainOf(calls, 'ranking_snapshots')[0].slice(1), [club, ...range('target_month')]);
  assert.deepEqual(chainOf(calls, 'goty_personal_categories'), [[['select', 'id, name, display_order'], ['eq', 'edition_year', 2026]]]);
  assert.deepEqual(chainOf(calls, 'goty_personal_picks'), [[['select', 'user_id, category_id, game_id, game_title, game_image_url'], ['eq', 'edition_year', 2026], ['in', 'user_id', members]]]);

  assert.deepEqual(chainOf(calls, 'cycle_note_snapshots'), [[['select', 'note_id, cycle_month, game_id, user_id'], club, ['eq', 'user_id', 'u1'], ...range('cycle_month')]]);
  assert.deepEqual(chainOf(calls, 'user_reward_grants'), [[['select', 'reward_id, granted_at, user_id'], ['eq', 'user_id', 'u1']]]);
  assert.deepEqual(chainOf(calls, 'game_notes'), [[['select', 'id, game_id, user_id'], ['eq', 'user_id', 'u1'], ['in', 'game_id', ['g-active']]]]);

  assert.deepEqual(chainOf(calls, 'games'), [[['select', '*'], ['in', 'id', ['g-closed', 'g-active', 'g-runner', 'g-old']]]]);
  assert.deepEqual(chainOf(calls, 'game_progress'), [[['select', 'game_id, user_id, status, rating, rating_details'], ['in', 'game_id', ['g-active']], ['in', 'user_id', members]]]);
  assert.deepEqual(chainOf(calls, 'favorite_games'), [[['select', 'user_id, game_id'], ['in', 'game_id', ['g-closed', 'g-active']], ['in', 'user_id', members]]]);
});

test('readYear reads no GOTY picks when the club has no GOTY edition that year', async () => {
  const { client, calls } = recorder({ ...liveRows, goty_events: { data: null } });
  const year = await client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  assert.deepEqual(chainOf(calls, 'goty_personal_categories'), []);
  assert.deepEqual(chainOf(calls, 'goty_personal_picks'), []);
  assert.deepEqual(year.personalByUserId.u1.gotyPersonalPicks, []);
});

test('readYear keeps reward grants of other clubs out of the year', async () => {
  const { client } = recorder({
    ...liveRows,
    user_reward_grants: { data: [{ reward_id: 'r1', granted_at: '2026-09-30T00:00:00Z', user_id: 'u1' }, { reward_id: 'other-club', granted_at: '2026-09-30T00:00:00Z', user_id: 'u1' }] },
  });
  const year = await client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  assert.deepEqual(year.personalByUserId.u1.privateRewardsUnlocked?.map(reward => reward.id), ['r1']);
});

test('readYear and readAvailableYears need a club', async () => {
  const supabase = { from: () => { throw new Error('no read without a club'); } } as unknown as SupabaseClient;
  const client = createDataClient({ supabase });
  await assert.rejects(client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false }), DataError);
  await assert.rejects(client.retrospective.readAvailableYears({ isDemo: false }), DataError);
});

test('readYear never selects note images or whole private rows', async () => {
  const { client, calls } = recorder(liveRows);
  await client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  const selects = calls.flatMap(call => call.chain.filter(step => step[0] === 'select').map(step => [call.table, String(step[1])]));
  assert.ok(selects.length > 0);
  for (const [table, columns] of selects) {
    assert.ok(!columns.includes('image_data_url'), `${table} selects image_data_url`);
    assert.ok(!columns.includes('body'), `${table} selects body`);
  }
  for (const table of ['cycle_note_snapshots', 'game_notes', 'user_reward_grants']) {
    for (const chain of chainOf(calls, table)) {
      assert.notEqual(chain[0][1], '*');
      assert.ok(chain.some(step => step[0] === 'eq' && step[1] === 'user_id' && step[2] === 'u1'));
    }
  }
});

test('readYear normalizes rows before building the year', async () => {
  const { client } = recorder(liveRows);
  const year = await client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  const [closed, active] = year.stages;
  assert.deepEqual(closed.members.map(member => [member.profile.id, member.status, member.rating, member.ratingDetails]), [
    ['u1', 'finished', 9, { story: 10 }],
    ['u2', 'not_started', null, null],
  ]);
  assert.equal(closed.runnerUpTitle, 'g-runner');
  assert.equal(closed.reward?.theme_id, 'ori');
  assert.deepEqual(active.members.map(member => [member.status, member.rating, member.favorite]), [['not_started', null, false], ['finished', 7, true]]);
  assert.deepEqual(active.gameChange, { previousTitle: 'g-old' });
  assert.deepEqual(active.voteCounts, { would_play: 0, neutral: 1, would_not_play: 1 });
  assert.equal(year.totalVotes, 2);
  assert.deepEqual(year.availableYears, [2026]);

  const me = year.personalByUserId.u1;
  assert.deepEqual(me.stages.map(stage => stage.notesCount), [1, 2]);
  assert.equal(me.privateNotesCount, 3);
  assert.deepEqual(me.privateRewardsUnlocked, [{ id: 'r1', name: 'Floresta de Nibel', theme_id: 'ori', club_month: '2026-09' }]);
  assert.deepEqual(me.gotyPersonalPicks, [{ categoryName: 'Meu GOTY', gameId: null, gameTitle: 'Hades', imageUrl: null }]);
  assert.equal(year.personalByUserId.u2.privateNotesCount, null);
  assert.equal(year.personalByUserId.u2.stages[1].myVoteReason, null);
});

const COUNTED = ['ranking_snapshots', 'votes', 'club_comments', 'comment_reactions'];
const { ranking_snapshots: ranking, votes, club_comments: comments, comment_reactions: reactions, ...others } = liveRows;
const tallies = {
  chosen: (ranking.data as object[]).slice(0, 1),
  runners_up: [{ target_month: '2026-09', game_id: 'g-runner', position: 2 }],
  votes: votes.data,
  vote_totals: [{ user_id: 'u1', choice: 'neutral', count: 1 }, { user_id: 'u2', choice: 'unavailable', count: 1 }, { user_id: 'u2', choice: 'would_not_play', count: 1 }],
  comments: (comments.data as object[]).map(row => ({ ...row, count: 1 })),
  reactions: (reactions.data as object[]).map(row => ({ ...row, count: 1 })),
};

test('readYear asks the server to count the year and builds the same year as from every row', async () => {
  const counted = recorder({ ...others, club_year_tallies: { data: tallies } });
  const year = await counted.client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  assert.deepEqual(chainOf(counted.calls, 'club_year_tallies'), [[['rpc', { target_club: CLUB, target_year: 2026 }]]]);
  assert.deepEqual(counted.calls.filter(call => COUNTED.includes(call.table)), []);
  assert.deepEqual(year, await recorder(liveRows).client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false }));

  const many = { ...tallies, vote_totals: [{ user_id: 'u1', choice: 'would_play', count: 900 }], comments: [{ user_id: 'u2', game_id: 'g-active', club_month: '2026-10', count: 40 }], reactions: [{ game_id: 'g-active', club_month: '2026-10', emoji: '🎮', count: 7 }] };
  const busy = await recorder({ ...others, club_year_tallies: { data: many } }).client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false });
  assert.deepEqual([busy.totalVotes, busy.totalComments, busy.totalReactions], [900, 40, 7]);
  assert.equal(busy.personalByUserId.u1.voteCounts.would_play, 900);
  assert.equal(busy.personalByUserId.u2.commentsCount, 40);
  assert.deepEqual(busy.stages[1].topReaction, { emoji: '🎮', count: 7 });
});

test('readYear does not hide an error of the count behind the old read', async () => {
  const { client, calls } = recorder({ ...liveRows, club_year_tallies: { error: { code: '42501' } } });
  await assert.rejects(client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false }), DataError);
  assert.deepEqual(calls.filter(call => COUNTED.includes(call.table)), []);
});

test('readYear skips game lookups when the year has no cycles', async () => {
  const { client, calls } = recorder({
    club_memberships: { data: [{ user_id: 'u1' }] },
    goty_events: { data: { edition_year: 2024 } },
    profiles: { data: [{ id: 'u1', name: 'Eu', avatar_url: null }] },
  });
  const year = await client.retrospective.readYear({ userId: 'u1', year: 2024, isDemo: false });
  assert.deepEqual(year.stages, []);
  assert.equal(year.personalByUserId.u1.privateNotesCount, 0);
  for (const table of ['games', 'game_progress', 'favorite_games', 'game_notes']) {
    assert.deepEqual(chainOf(calls, table), [], table);
  }
  assert.deepEqual(chainOf(calls, 'goty_personal_categories'), [[['select', 'id, name, display_order'], ['eq', 'edition_year', 2024]]]);
});

test('readYear wraps query errors in a DataError', async () => {
  const cause = { code: 'XX000', message: 'boom' };
  const { client } = recorder({ ...liveRows, comment_reactions: { error: cause } });
  await assert.rejects(
    client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false }),
    (error: unknown) => error instanceof DataError
      && error.operation === 'carregar retrospectiva'
      && error.message === 'Não foi possível carregar a retrospectiva do clube.'
      && error.cause === cause,
  );
  const second = recorder({ ...liveRows, game_progress: { error: { code: 'PGRST301' } } });
  await assert.rejects(
    second.client.retrospective.readYear({ userId: 'u1', year: 2026, isDemo: false }),
    (error: unknown) => error instanceof DataError && error.message === 'Sua sessão expirou. Entre novamente para continuar.',
  );
  const years = recorder({ club_cycles: { error: cause } });
  await assert.rejects(
    years.client.retrospective.readAvailableYears({ isDemo: false }),
    (error: unknown) => error instanceof DataError && error.operation === 'ler anos da retrospectiva',
  );
});

test('live reads without Supabase fail with a DataError', async () => {
  const client = new RetrospectiveDataClient();
  await assert.rejects(
    client.readYear({ userId: 'u1', year: 2026, isDemo: false }),
    (error: unknown) => error instanceof DataError && error.message === 'Configure o Supabase para carregar a retrospectiva.',
  );
  await assert.rejects(client.readAvailableYears({ isDemo: false }), DataError);
});

const privateTables = ['cycle_note_snapshots', 'game_notes', 'user_reward_grants'];

test('a public read never queries private tables and returns no private fields', async () => {
  const { client, calls } = recorder(liveRows);
  const year = await client.retrospective.readYear({ userId: null, year: 2026, isDemo: false });
  for (const table of privateTables) assert.deepEqual(chainOf(calls, table), [], table);
  assert.ok(calls.some(call => call.table === 'game_progress'));
  assert.ok(calls.some(call => call.table === 'games'));

  assert.deepEqual(year.stages.map(stage => stage.month), ['2026-09', '2026-10']);
  for (const summary of Object.values(year.personalByUserId)) {
    assert.equal(summary.isSelf, false);
    assert.equal(summary.privateNotesCount, null);
    assert.equal(summary.privateRewardsUnlocked, null);
    assert.ok(summary.stages.every(stage => stage.notesCount === null));
  }
  assert.deepEqual(year.personalByUserId.u1.gotyPersonalPicks, [{ categoryName: 'Meu GOTY', gameId: null, gameTitle: 'Hades', imageUrl: null }]);
});

test('a public demo read has no viewer and no private fields', async () => {
  const client = createDataClient();
  const year = await client.retrospective.readYear({ userId: null, year: 2026, isDemo: true });
  assert.equal(year.stages.length, 5);
  for (const summary of Object.values(year.personalByUserId)) {
    assert.deepEqual([summary.isSelf, summary.privateNotesCount, summary.privateRewardsUnlocked], [false, null, null]);
  }
});
