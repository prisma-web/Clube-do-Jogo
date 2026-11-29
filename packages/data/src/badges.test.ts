import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createDataClient, DataError } from './index';

type Step = [string, ...unknown[]];
type Call = { table: string; chain: Step[] };
type Result = { data?: unknown; error?: unknown };

function recorder(results: Record<string, Result | ((chain: Step[]) => Result)>) {
  const calls: Call[] = [];
  const supabase = {
    from(table: string) {
      const call: Call = { table, chain: [] };
      calls.push(call);
      const outcome = () => {
        const result = results[table];
        const value = typeof result === 'function' ? result(call.chain) : result;
        return { data: value?.data ?? null, error: value?.error ?? null };
      };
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
  } as unknown as SupabaseClient;
  return { client: createDataClient({ supabase }), calls };
}

const reactionPage = (from: number, size: number) => Array.from({ length: size }, (_, index) => ({
  id: `r${from + index}`,
  comment_id: 'c-bia',
  user_id: `u${(from + index) % 3}`,
  club_month: '2026-09',
}));

const snapshotPage = (from: number, size: number) => Array.from({ length: size }, (_, index) => ({
  id: `s${from + index}`,
  cycle_month: '2026-09',
  game_id: 'hades',
  user_id: `u-snap-${from + index}`,
  status: 'not_started',
  finished_at: null,
}));

const liveProgressPage = (from: number, size: number) => Array.from({ length: size }, (_, index) => ({
  id: `g${from + index}`,
  game_id: 'celeste',
  user_id: `u-live-${from + index}`,
  status: 'not_started',
  finished_at: null,
}));

const liveRows: Record<string, Result | ((chain: Step[]) => Result)> = {
  club_months: {
    data: [
      { month: '2026-09', game_id: 'hades', status: 'closed', started_at: '2026-09-01T00:00:00Z', closed_at: '2026-09-30T00:00:00Z' },
      { month: '2026-10', game_id: 'celeste', status: 'active', started_at: '2026-10-01T00:00:00Z', closed_at: null },
    ],
  },
  games: { data: [{ id: 'hades', title: 'Hades', image_url: 'https://img/hades.jpg' }, { id: 'celeste', title: 'Celeste', image_url: null }] },
  cycle_progress_snapshots: chain => {
    const range = chain.find(step => step[0] === 'range') as [string, number, number];
    return {
      data: range[1] === 0
        ? snapshotPage(0, 1000)
        : [
          { id: 's-ana', cycle_month: '2026-09', game_id: 'hades', user_id: 'ana', status: 'finished', finished_at: '2026-09-04T00:00:00Z' },
          { id: 's-bia', cycle_month: '2026-09', game_id: 'hades', user_id: 'bia', status: 'finished', finished_at: '2026-09-02T00:00:00Z' },
        ],
    };
  },
  game_progress: chain => {
    const range = chain.find(step => step[0] === 'range') as [string, number, number];
    return {
      data: range[1] === 0
        ? liveProgressPage(0, 1000)
        : [{ id: 'g-ana', game_id: 'celeste', user_id: 'ana', status: 'finished', finished_at: '2026-10-03T00:00:00Z' }],
    };
  },
  club_comments: { data: [{ id: 'c-bia', user_id: 'bia', game_id: 'hades', club_month: '2026-09', created_at: '2026-09-05T00:00:00Z' }] },
  comment_reactions: chain => {
    const range = chain.find(step => step[0] === 'range') as [string, number, number];
    return { data: range[1] === 0 ? reactionPage(0, 1000) : reactionPage(range[1], 2) };
  },
};

test('demo mode computes badges without touching Supabase', async () => {
  const badges = await createDataClient().readClubBadges({ isDemo: true });
  assert.deepEqual(badges['demo-user'].map(badge => badge.kind), ['finish_streak', 'comment_of_month', 'first_finisher']);
});

test('live badges come from cycles and every page of frozen progress, live progress and reactions', async () => {
  const { client, calls } = recorder(liveRows);
  const badges = await client.readClubBadges({ isDemo: false });
  assert.deepEqual(badges.bia.map(badge => `${badge.kind}:${badge.game.title}`), ['first_finisher:Hades', 'comment_of_month:Hades']);
  assert.deepEqual(badges.ana.map(badge => `${badge.kind}:${badge.game.title}`), ['first_finisher:Celeste']);
  const rangesFor = (table: string) => calls
    .filter(call => call.table === table)
    .map(call => call.chain.find(step => step[0] === 'range'));
  assert.deepEqual(rangesFor('cycle_progress_snapshots'), [['range', 0, 999], ['range', 1000, 1999]]);
  assert.deepEqual(rangesFor('game_progress'), [['range', 0, 999], ['range', 1000, 1999]]);
  assert.deepEqual(rangesFor('comment_reactions'), [['range', 0, 999], ['range', 1000, 1999]]);
  const comments = calls.find(call => call.table === 'club_comments');
  assert.deepEqual(comments?.chain.find(step => step[0] === 'in'), ['in', 'club_month', ['2026-09']]);
  const live = calls.find(call => call.table === 'game_progress');
  assert.deepEqual(live?.chain.find(step => step[0] === 'in'), ['in', 'game_id', ['celeste']]);
});

test('a club without cycles has no badges and reads nothing else', async () => {
  const { client, calls } = recorder({ club_months: { data: [] } });
  assert.deepEqual(await client.readClubBadges({ isDemo: false }), {});
  assert.deepEqual(calls.map(call => call.table), ['club_months']);
});

test('read failures surface as a data error', async () => {
  const { client } = recorder({ ...liveRows, cycle_progress_snapshots: { error: { message: 'boom' } } });
  await assert.rejects(client.readClubBadges({ isDemo: false }), DataError);
});
