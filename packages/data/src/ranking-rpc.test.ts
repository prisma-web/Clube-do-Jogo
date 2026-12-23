import assert from 'node:assert/strict';
import test from 'node:test';
import { rankingVoters } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';
import { createDataClient } from './index';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const userId = '00000000-0000-4000-8000-000000000001';

const compactGame = (id: string, title: string) => ({ id, title, duration_hours: 12, average_rating: 80, image_url: null });

test('the compact ranking lists each person once and reads back as full voters, reasons and my choice', async () => {
  const calls: string[] = [];
  const supabase = {
    rpc: async (name: string) => {
      calls.push(name);
      return { data: {
        mode: 'live', privacy: 'open', me: 1,
        people: [{ id: 'bia', name: 'Bia', avatar_url: 'https://x/bia.webp', avatar_crop: { x: 1, y: 2, zoom: 1 } }, { id: userId, name: 'Ana', avatar_url: null }],
        items: [
          { game: compactGame('celeste', 'Celeste'), added_at: '2026-12-01T10:00:00Z', counts: [1, 0, 1], would_play: [0], neutral: null, would_not_play: [[1, 'other', 'Já cansei']], completed_count: 1, completed_by_me: true, in_backlog: false },
          { game: compactGame('hades', 'Hades'), added_at: '2026-12-02T10:00:00Z', counts: [2, 0, 0], would_play: [1, 0], neutral: null, would_not_play: null, completed_count: 0, completed_by_me: false, in_backlog: true },
          { game: compactGame('inside', 'Inside'), added_at: '2026-12-03T10:00:00Z', counts: [0, 1, 0], would_play: null, neutral: [0], would_not_play: null, completed_count: 0, completed_by_me: false, in_backlog: false },
        ],
      }, error: null };
    },
  } as unknown as DataSupabaseClient;
  const items = await createDataClient({ supabase, clubId }).readRanking({ userId, isDemo: false, month: '2026-11' });

  assert.deepEqual(calls, ['club_ranking_compact']);
  assert.deepEqual(items.map(item => [item.game.id, item.totalPoints, item.myChoice, item.votesCount]), [['hades', 2, 'would_play', 2], ['celeste', 0, 'would_not_play', 2], ['inside', 0, null, 1]]);
  assert.deepEqual(items[0]?.choiceProfiles.would_play.map(person => person.name), ['Ana', 'Bia']);
  assert.deepEqual(items[1]?.choiceProfiles.would_not_play, [{ id: userId, name: 'Ana', avatar_url: null, reason: 'other', reasonText: 'Já cansei' }]);
  assert.deepEqual([items[1]?.myReason, items[1]?.myReasonText, items[1]?.completedByMe, items[1]?.completedCount], ['other', 'Já cansei', true, 1]);
  assert.equal(items[2]?.votedByMe, false);
});

test('a hidden compact ballot shows my own vote, no counts of others and no points', async () => {
  const supabase = { rpc: async () => ({ data: {
    mode: 'live', privacy: 'hidden', me: 0, people: [{ id: userId, name: 'Ana', avatar_url: null }],
    items: [
      { game: compactGame('hades', 'Hades'), added_at: '2026-12-01T10:00:00Z', counts: null, would_play: [0], neutral: null, would_not_play: null, completed_count: 0, completed_by_me: false, in_backlog: false },
      { game: compactGame('inside', 'Inside'), added_at: '2026-12-01T10:00:00Z', counts: null, would_play: null, neutral: null, would_not_play: null, completed_count: 0, completed_by_me: false, in_backlog: false },
    ],
  }, error: null }) } as unknown as DataSupabaseClient;
  const items = await createDataClient({ supabase, clubId }).readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(items.map(item => [item.game.id, item.totalPoints, item.myChoice, item.votesCount, item.choiceCounts.would_play]), [['hades', 0, 'would_play', 1, 1], ['inside', 0, null, 0, 0]]);
});

test('a closed month in the compact format keeps its frozen counts, voter order and scores', async () => {
  const supabase = { rpc: async () => ({ data: {
    mode: 'snapshot', privacy: 'open', me: null, people: [{ id: 'bia', name: 'Bia', avatar_url: null }, { id: 'caio', name: 'Caio', avatar_url: null }],
    items: [{ game: compactGame('hades', 'Hades'), added_at: '2026-11-01T10:00:00Z', counts: [2, 0, 1], would_play: [0], neutral: null, would_not_play: [1], voters: [1, 0], vote_count: 3, completed_count: 4, completed_by_me: false, playtime_points: 3, rating_multiplier: 0.8, legacy_total_points: 9.6, in_backlog: false }],
  }, error: null }) } as unknown as DataSupabaseClient;
  const [item] = await createDataClient({ supabase, clubId }).readRanking({ userId, isDemo: false, month: '2026-10', historical: true });
  assert.deepEqual(item?.choiceCounts, { would_play: 2, neutral: 0, would_not_play: 1 });
  assert.deepEqual(rankingVoters(item!).map(person => person.id), ['caio', 'bia']);
  assert.deepEqual([item?.votesCount, item?.completedCount, item?.totalPoints, item?.legacyTotalPoints, item?.playtimePoints], [3, 4, 1, 9.6, 3]);
});

test('um servidor sem o formato compacto responde por club_ranking, com o mês de voto', async () => {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const supabase = {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === 'club_ranking_compact') return { data: null, error: { code: '42883', message: 'Function not found' } };
      return {
        data: {
          mode: 'live',
          items: [{
            game: { id: 'hades', title: 'Hades', duration_hours: 22, average_rating: 90, image_url: null },
            added_at: '2026-12-01T10:00:00.000Z',
            would_play: [{ id: userId, name: 'Ana', avatar_url: null, reason: 'other', reasonText: 'Quero jogar' }],
            would_not_play: [],
            would_play_count: 1,
            would_not_play_count: 0,
            points: 1,
            completed_by: [],
            completed_count: 0,
            completed_by_me: false,
            my_choice: 'would_play',
            my_reason: 'other',
            my_reason_text: 'Quero jogar',
            in_backlog: true,
          }],
        },
        error: null,
      };
    },
  } as unknown as DataSupabaseClient;

  const items = await createDataClient({ supabase, clubId }).readRanking({
    userId,
    isDemo: false,
    month: '2026-11',
  });

  const args = { target_club: clubId, vote_month: '2026-12' };
  assert.deepEqual(calls, [{ name: 'club_ranking_compact', args }, { name: 'club_ranking', args }]);
  assert.equal(items[0]?.game.description, '');
  assert.equal(items[0]?.myReasonText, 'Quero jogar');
  assert.deepEqual(rankingVoters(items[0]!).map(person => person.name), ['Ana']);
  assert.equal(items[0]?.inBacklog, true);
});

test('club_ranking neutral answers: own group, my choice, zero points; older servers read as nobody neutral', async () => {
  const item = (extra: Record<string, unknown>) => ({
    game: { id: 'hades', title: 'Hades', duration_hours: 12, average_rating: 80, image_url: null },
    added_at: '2026-12-01T10:00:00.000Z',
    would_play: [{ id: 'bia', name: 'Bia', avatar_url: null, reason: null, reasonText: null }],
    would_not_play: [],
    would_play_count: 1,
    would_not_play_count: 0,
    points: 1,
    completed_by: [],
    completed_count: 0,
    completed_by_me: false,
    my_choice: null,
    in_backlog: false,
    ...extra,
  });
  const reply = (row: Record<string, unknown>) => ({
    rpc: async () => ({ data: { mode: 'live', items: [row] }, error: null }),
  } as unknown as DataSupabaseClient);

  const [live] = await createDataClient({
    supabase: reply(item({
      neutral: [{ id: userId, name: 'Ana', avatar_url: null, reason: null, reasonText: null }],
      neutral_count: 1,
      my_choice: 'neutral',
    })),
    clubId,
  }).readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(live?.choiceCounts, { would_play: 1, neutral: 1, would_not_play: 0 });
  assert.equal(live?.myChoice, 'neutral');
  assert.equal(live?.votedByMe, true);
  assert.equal(live?.votesCount, 2);
  assert.equal(live?.totalPoints, 1);
  assert.equal(live?.legacyTotalPoints, 4.8);

  const [older] = await createDataClient({ supabase: reply(item({})), clubId })
    .readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(older?.choiceCounts, { would_play: 1, neutral: 0, would_not_play: 0 });
  assert.deepEqual(older?.choiceProfiles.neutral, []);
});

test('ranking volta ao caminho anterior somente quando PostgREST ainda não conhece club_ranking', async () => {
  const calls: string[] = [];
  const voteQuery = {
    select() { return voteQuery; },
    eq() { return voteQuery; },
    then(resolve: (value: { data: never[]; error: null }) => unknown) {
      calls.push('votes');
      return Promise.resolve(resolve({ data: [], error: null }));
    },
  };
  const supabase = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Function not found' } }),
    from: (table: string) => {
      assert.equal(table, 'votes');
      return voteQuery;
    },
  } as unknown as DataSupabaseClient;

  const items = await createDataClient({ supabase, clubId }).readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(items, []);
  assert.deepEqual(calls, ['votes']);

  const back = { rpc: async (name: string) => { calls.push(name); return { data: { mode: 'live', items: [] }, error: null }; } } as unknown as DataSupabaseClient;
  await createDataClient({ supabase: back, clubId }).readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(calls, ['votes', 'club_ranking'], 'a passing absence does not leave the session on the tables');
});
