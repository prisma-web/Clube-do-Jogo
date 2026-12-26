import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient, type Database } from '@clube-do-jogo/data';
import type { GotyFullState } from '@clube-do-jogo/domain';
import { createDemoGotyState } from '@clube-do-jogo/domain/demo';
import { refreshGotyResults } from '../src/goty';

const YEAR = 2026;
const CLOSED_AT = '2026-12-10T23:59:00Z';
const AFTER_CLOSING = '2026-12-11T01:00:00Z';
const LOADED_AT = Date.parse(AFTER_CLOSING);
const queryKey = ['goty', 1, 'ana', 'state', YEAR];

function ceremony({ winners = 1, winnerSetAt = AFTER_CLOSING, status = 'open' as GotyFullState['event']['status'], canManage = false } = {}) {
  const demo = createDemoGotyState();
  const state: GotyFullState = {
    ...demo,
    canManage,
    event: { ...demo.event, status, voting_closes_at: CLOSED_AT },
    categories: demo.categories.map((category, index) => ({
      ...category,
      winner_nominee_id: index < winners ? category.nominees[0].id : null,
      winner_set_at: index < winners ? winnerSetAt : null,
    })),
  };
  const server = { event: state.event, categories: state.categories.map((category) => ({ ...category, nominees: undefined })), online: true };
  const asked: string[] = [];
  let hold: Promise<void> | undefined;
  const network: typeof fetch = async (input) => {
    const table = new URL(input instanceof Request ? input.url : String(input)).pathname.split('/').pop() ?? '';
    asked.push(table);
    const body = JSON.stringify(table === 'goty_events' ? [server.event] : server.categories);
    await hold;
    return server.online ? new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }) : new Response('{"message":"no"}', { status: 400 });
  };
  const supabase = createClient<Database>('https://project.supabase.co', 'anon-key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: network } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(queryKey, state, { updatedAt: LOADED_AT });
  const goty = createDataClient({ supabase, clubId: null }).goty;
  return {
    state,
    asked,
    queryClient,
    announce(index: number) {
      server.categories = server.categories.map((row, at) => (at === index ? { ...row, winner_nominee_id: state.categories[index].nominees[1].id } : row));
    },
    server,
    holdReplies(until: Promise<void> | undefined) {
      hold = until;
    },
    refresh: (isCurrent = () => true) => refreshGotyResults({ queryClient, goty, queryKey, editionYear: YEAR, isCurrent }),
    shown: () => queryClient.getQueryData<GotyFullState>(queryKey)!,
    rereadsAll: () => queryClient.getQueryState(queryKey)!.isInvalidated,
  };
}

test('a new winner reads the event and the categories, and keeps every vote on screen', async (t) => {
  const live = ceremony();
  t.after(() => live.queryClient.clear());
  live.announce(1);
  await live.refresh();
  assert.deepEqual(live.asked.sort(), ['goty_categories', 'goty_events']);
  assert.equal(live.shown().categories[1].winner_nominee_id, live.state.categories[1].nominees[1].id);
  assert.deepEqual(live.shown().categories[1].nominees, live.state.categories[1].nominees);
  assert.equal(live.shown().bolaoVotes, live.state.bolaoVotes);
  assert.equal(live.queryClient.getQueryState(queryKey)!.dataUpdatedAt, LOADED_AT, 'the votes keep their real age');
  assert.equal(live.rereadsAll(), false);
});

test('a locked edition with a winner reads only the winners', async (t) => {
  const live = ceremony({ status: 'locked', winnerSetAt: '2026-12-09T12:00:00Z' });
  t.after(() => live.queryClient.clear());
  live.announce(1);
  await live.refresh();
  assert.equal(live.rereadsAll(), false);
});

test('everything is read again when only the clock of the device says that voting had closed, or an admin edits here', async (t) => {
  for (const options of [{ winners: 0 }, { winnerSetAt: '2026-12-10T12:00:00Z' }, { canManage: true }]) {
    const live = ceremony(options);
    t.after(() => live.queryClient.clear());
    live.announce(1);
    await live.refresh();
    assert.equal(live.rereadsAll(), true);
  }
});

test('everything is read again when the event itself changed, a category is new, a winner is not on screen or the short read fails', async (t) => {
  const changes: Array<(server: ReturnType<typeof ceremony>['server']) => void> = [
    (server) => void (server.event = { ...server.event, status: 'results_published' }),
    (server) => void (server.categories = [...server.categories, { ...server.categories[0], id: 'new' }]),
    (server) => void (server.categories = server.categories.map((row, at) => (at === 1 ? { ...row, winner_nominee_id: 'added-later' } : row))),
    (server) => void (server.online = false),
  ];
  for (const change of changes) {
    const live = ceremony();
    t.after(() => live.queryClient.clear());
    change(live.server);
    await live.refresh();
    assert.equal(live.rereadsAll(), true);
    assert.equal(live.shown(), live.state);
  }
});

test('an older reply never covers a newer one, nor a change made meanwhile', async (t) => {
  const live = ceremony();
  t.after(() => live.queryClient.clear());
  let release = () => undefined as void;
  live.holdReplies(new Promise((resolve) => (release = resolve)));
  const older = live.refresh(() => false);
  const changed = live.refresh();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const edited = { ...live.state, canManage: !live.state.canManage };
  live.queryClient.setQueryData(queryKey, edited);
  release();
  await Promise.all([older, changed]);
  assert.deepEqual(live.shown(), edited);
  assert.equal(live.rereadsAll(), true);
});
