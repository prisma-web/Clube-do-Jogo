import assert from 'node:assert/strict';
import test from 'node:test';
import { createList, DIARY_GAME_COLUMNS, DIARY_PAGE_SIZE, GAME_DESCRIPTIONS_BATCH, fetchCyclePeriods, fetchDiaryPage, fetchFavorites, fetchGameDescriptions, fetchListDetail, fetchLists, fetchShelves, insertListItem, isListPositionTaken, reorderList } from './diary';
import type { DataSupabaseClient } from './supabase';

type Answer = { data?: unknown; error?: { code: string; message?: string } | null };

function fake(answers: Record<string, Answer[]>) {
  const calls: unknown[][] = [];
  const query = (name: string): unknown => new Proxy({}, {
    get: (_target, method) => method === 'then'
      ? (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...answers[name]?.shift() }).then(resolve)
      : (...args: unknown[]) => {
        calls.push([name, method, ...args]);
        return query(name);
      },
  });
  const supabase = { from: query, rpc: (name: string, args: unknown) => (calls.push([name, args]), query(name)) };
  return { supabase: supabase as unknown as DataSupabaseClient, calls };
}

const game = (id: string) => ({ id, title: id, image_url: null });

test('the diary page keeps one extra row only to know there is more, and drops rows without a game', async () => {
  const rows = [
    { id: 'a', game: game('g1') },
    { id: 'b', game: null },
    { id: 'c', game: game('g3') },
    { id: 'd', game: game('g4') },
  ];
  const { supabase, calls } = fake({ game_logs: [{ data: rows }] });
  const page = await fetchDiaryPage(supabase, 'u', { offset: 10, limit: 2 });
  assert.deepEqual(page.entries.map((entry) => entry.id), ['a', 'c']);
  assert.equal(page.hasMore, true);
  assert.deepEqual(calls.find((call) => call[1] === 'range'), ['game_logs', 'range', 10, 12]);
  assert.equal(DIARY_PAGE_SIZE, 50);
});

test('the last diary page has no more', async () => {
  const { supabase } = fake({ game_logs: [{ data: [{ id: 'a', game: game('g1') }] }] });
  assert.deepEqual(await fetchDiaryPage(supabase, 'u'), { entries: [{ id: 'a', game: game('g1') }], hasMore: false });
});

test('a preview reads the audience rpc instead of the table', async () => {
  const { supabase, calls } = fake({ profile_preview_logs: [{ data: [] }] });
  await fetchDiaryPage(supabase, 'u', {}, { follower: true });
  assert.deepEqual(calls[0], ['profile_preview_logs', { as_follower: true }]);
});

test('database errors are thrown as they came', async () => {
  const error = { code: '42501', message: 'denied' };
  await assert.rejects(fetchDiaryPage(fake({ game_logs: [{ error }] }).supabase, 'u'), (thrown) => thrown === error);
  await assert.rejects(reorderList(fake({ reorder_game_list: [{ error }] }).supabase, 'l', ['g']), (thrown) => thrown === error);
  await assert.rejects(
    createList(fake({ game_lists: [{ error }] }).supabase, { title: 't', description: null, ranked: false, visibility: 'public' }),
    (thrown) => thrown === error,
  );
});

test('shelves carry the current and latest rating of each game', async () => {
  const { supabase } = fake({
    game_statuses: [{ data: [{ status: 'finished', updated_at: 'x', game: game('g1') }, { status: 'want', updated_at: 'y', game: null }] }],
    game_logs: [{ data: [{ id: 'r', game_id: 'g1', status_after: 'finished', rating: 4, played_on: '2026-12-01', created_at: 'z' }] }],
  });
  const shelves = await fetchShelves(supabase, 'u');
  assert.equal(shelves.length, 1);
  assert.deepEqual([shelves[0].rating, shelves[0].latestRating], [4, 4]);
});

test('list cards come counted from the server, without the games they do not show', async () => {
  const summary = { id: 'l', title: 'Lista', item_count: 80, covers: [game('g1')] };
  const { supabase, calls } = fake({ list_summaries: [{ data: [summary] }, { data: [] }] });
  assert.deepEqual(await fetchLists(supabase, 'u'), [summary]);
  await fetchLists(supabase, 'u', { follower: true });
  assert.deepEqual(calls, [
    ['list_summaries', { target_owner: 'u' }],
    ['list_summaries', { target_owner: 'u', as_follower: true }],
  ]);
  const error = { code: '42501' };
  await assert.rejects(fetchLists(fake({ list_summaries: [{ error }] }).supabase, 'u'), (thrown) => thrown === error);
});

test('before the server counts lists, they show the first five covers in order, and favorites drop rows without a game', async () => {
  const items = [6, 5, 4, 3, 2, 1].map((position) => ({ position, game: game(`g${position}`) }));
  const absent = { error: { code: 'PGRST202' } };
  const lists = await fetchLists(fake({ list_summaries: [absent], game_lists: [{ data: [{ id: 'l', items: [...items, { position: 0, game: null }] }] }] }).supabase, 'u');
  assert.equal(lists[0].item_count, 6);
  assert.deepEqual(lists[0].covers.map((cover) => cover.id), ['g1', 'g2', 'g3', 'g4', 'g5']);
  const favorites = await fetchFavorites(
    fake({ favorite_games: [{ data: [{ game: null, position: 1, created_at: 'a' }, { game: game('g'), position: 2, created_at: 'b' }] }] }).supabase,
    'u',
  );
  assert.deepEqual(favorites.map((favorite) => favorite.game.id), ['g']);
});

test('a malformed list id is a missing list, other errors are thrown', async () => {
  assert.equal(await fetchListDetail(fake({ game_lists: [{ error: { code: '22P02' } }] }).supabase, 'x'), null);
  assert.equal(await fetchListDetail(fake({ game_lists: [{ data: null }] }).supabase, 'x'), null);
  const error = { code: '500' };
  await assert.rejects(fetchListDetail(fake({ game_lists: [{ error }] }).supabase, 'x'), (thrown) => thrown === error);
});

test('a list opens with the lean game columns and no synopsis', async () => {
  const list = { id: 'l', owner_id: 'u', title: 'Lista' };
  const { supabase, calls } = fake({ game_lists: [{ data: { ...list, items: [{ position: 2, note: null, game: game('g2') }, { position: 1, note: 'n', game: game('g1') }] } }] });
  const detail = await fetchListDetail(supabase, 'l');
  const select = calls.find((call) => call[0] === 'game_lists' && call[1] === 'select');
  assert.deepEqual(select, ['game_lists', 'select', `*, items:game_list_items(position,note,added_at,game:games(${DIARY_GAME_COLUMNS}))`]);
  assert.doesNotMatch(String(select?.[2]), /description/);
  assert.deepEqual(detail?.items.map((item) => item.game.id), ['g1', 'g2']);
});

test('synopses are read by game id in bounded batches and only the ones that exist are kept', async () => {
  const ids = Array.from({ length: GAME_DESCRIPTIONS_BATCH + 1 }, (_, index) => `g${index}`);
  const { supabase, calls } = fake({
    games: [
      { data: [{ id: 'g0', description: 'Primeiro' }, { id: 'g1', description: null }] },
      { data: [{ id: `g${GAME_DESCRIPTIONS_BATCH}`, description: 'Último' }] },
    ],
  });
  const descriptions = await fetchGameDescriptions(supabase, [...ids, 'g0']);
  assert.deepEqual(descriptions, { g0: 'Primeiro', [`g${GAME_DESCRIPTIONS_BATCH}`]: 'Último' });
  assert.deepEqual(calls.filter((call) => call[1] === 'select'), [['games', 'select', 'id,description'], ['games', 'select', 'id,description']]);
  const batches = calls.filter((call) => call[1] === 'in');
  assert.deepEqual(batches.map((call) => (call[3] as string[]).length), [GAME_DESCRIPTIONS_BATCH, 1]);
  assert.deepEqual(calls.filter((call) => call[1] === 'limit').map((call) => call[2]), [GAME_DESCRIPTIONS_BATCH, 1]);
  assert.deepEqual(await fetchGameDescriptions(fake({}).supabase, []), {});
  const error = { code: '42501' };
  await assert.rejects(fetchGameDescriptions(fake({ games: [{ error }] }).supabase, ['g']), (thrown) => thrown === error);
});

test('cycle periods read every club and skip a club that fails', async () => {
  const ok = fake({ club_cycles: [{ data: [{ month: '2026-11', status: 'closed', started_at: 's', ends_at: 'e', closed_at: null }] }] });
  const broken = fake({ club_cycles: [{ error: { code: '42501' } }] });
  const periods = await fetchCyclePeriods(
    [{ id: 'c1', name: 'Um' }, { id: 'c2', name: 'Dois' }],
    (clubId) => (clubId === 'c1' ? ok.supabase : broken.supabase),
    'g1',
  );
  assert.deepEqual(periods, [{ clubId: 'c1', clubName: 'Um', month: '2026-11', startedAt: 's', endedAt: 'e' }]);
  assert.deepEqual(ok.calls.find((call) => call[1] === 'eq'), ['club_cycles', 'eq', 'game_id', 'g1']);
});

test('a list item put back at a place taken meanwhile goes to the end instead of failing as a duplicate', async () => {
  const taken = { code: '23505', message: 'duplicate key value violates unique constraint "game_list_items_position_key"' };
  const { supabase, calls } = fake({ game_list_items: [{ error: taken }, {}] });
  assert.equal(await insertListItem(supabase, 'l', 'g', { position: 2, note: 'nota' }), false);
  assert.deepEqual(
    calls.filter((call) => call[1] === 'insert').map((call) => call[2]),
    [
      { list_id: 'l', game_id: 'g', position: 2, note: 'nota' },
      { list_id: 'l', game_id: 'g', note: 'nota' },
    ],
  );
});

test('a list item that is already in the list still fails, and a plain insert reports its place as kept', async () => {
  const duplicate = { code: '23505', message: 'duplicate key value violates unique constraint "game_list_items_pkey"' };
  await assert.rejects(insertListItem(fake({ game_list_items: [{ error: duplicate }] }).supabase, 'l', 'g', { position: 2 }), (thrown) => thrown === duplicate);
  assert.equal(await insertListItem(fake({ game_list_items: [{}] }).supabase, 'l', 'g'), true);
  assert.equal(isListPositionTaken(duplicate), false);
  assert.equal(isListPositionTaken({ code: '23505', message: '', details: 'game_list_items_position_key' }), true);
  assert.equal(isListPositionTaken(null), false);
});
