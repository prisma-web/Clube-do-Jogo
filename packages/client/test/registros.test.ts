import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient, type InfiniteData } from '@tanstack/react-query';
import { createSupabaseDataPort, createDataClient, type DataSupabaseClient, type CycleState, type DiaryEntry, type DiaryGame, type DiaryPage, type GameMarksSnapshot, type ShelfEntry } from '@clube-do-jogo/data';
import { achievementLabels, actionForm, registroMessages, type GameLog, type GameRegistros } from '@clube-do-jogo/domain';
import { demoDiary, demoShelves } from '../src/demo-diary';
import { keys } from '../src/keys';
import { profileKeys } from '../src/profile';
import { diaryWith, registroActions, shelfWith } from '../src/registros';
import type { ClientSession, Toast } from '../src/session';

const outerWilds: DiaryGame = { id: 'outer-wilds', title: 'Outer Wilds', image_url: null };
const celeste: DiaryGame = { id: 'celeste', title: 'Celeste', image_url: null };
const demoCycleGame: DiaryGame = { id: 'hades', title: 'Hades', image_url: null };

function log(id: string, gameId: string, playedOn: string): GameLog {
  return {
    id,
    user_id: 'user-1',
    game_id: gameId,
    played_on: playedOn,
    status_after: 'finished',
    rating: null,
    liked: false,
    review: null,
    spoiler: false,
    platform: null,
    replay: false,
    visibility: 'public',
    created_at: `${playedOn}T12:00:00.000Z`,
    updated_at: `${playedOn}T12:00:00.000Z`,
  };
}

const entry = (registro: GameLog, game: DiaryGame): DiaryEntry => ({ ...registro, game });
const shelf = (game: DiaryGame, status: ShelfEntry['status'], updatedAt: string): ShelfEntry => ({ game, status, updated_at: updatedAt, rating: null, latestRating: null });
const pages = (...list: DiaryPage[]): InfiniteData<DiaryPage, unknown> => ({ pages: list, pageParams: list.map((_, index) => index * 10) });

function session(overrides: Partial<ClientSession> = {}): ClientSession {
  return {
    ready: true,
    userId: 'user-1',
    isDemo: false,
    sessionEpoch: 1,
    dataClient: createDataClient({ clubId: 'club-1' }),
    dataPort: () => null,
    newId: () => 'new-id',
    notify: { show: () => undefined, dismiss: () => undefined },
    ...overrides,
  };
}

function statusesClient(error: unknown = null) {
  const writes: string[] = [];
  const client = {
    from: (table: string) => {
      if (table !== 'game_statuses') throw new Error(`unexpected read of ${table}`);
      return {
        upsert: () => {
          writes.push('upsert');
          return Promise.resolve({ error });
        },
      };
    },
  } as unknown as DataSupabaseClient;
  return { client, writes };
}

test('shelfWith puts a new status on top, keeps the date of an unchanged one and drops a cleared one', () => {
  const entries = [shelf(celeste, 'playing', '2026-12-01T00:00:00.000Z')];
  const added = shelfWith(entries, outerWilds.id, outerWilds, { status: 'want', registros: [] });
  assert.deepEqual(added?.map((item) => [item.game.id, item.status]), [['outer-wilds', 'want'], ['celeste', 'playing']]);
  const same = shelfWith(entries, celeste.id, null, { status: 'playing', registros: [] });
  assert.equal(same?.[0].updated_at, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(shelfWith(entries, celeste.id, null, { status: null, registros: [] }), []);
});

test('shelfWith cannot add a game it does not know', () => {
  assert.equal(shelfWith([], outerWilds.id, null, { status: 'want', registros: [] }), null);
});

test('diaryWith files each registro in the page it belongs to and leaves the unloaded tail alone', () => {
  const diary = pages(
    { entries: [entry(log('a', 'celeste', '2026-12-08'), celeste), entry(log('b', 'celeste', '2026-12-05'), celeste)], hasMore: true },
    { entries: [entry(log('c', 'celeste', '2026-11-20'), celeste), entry(log('old', 'outer-wilds', '2026-11-10'), outerWilds)], hasMore: true },
  );
  const next = diaryWith(diary, outerWilds.id, null, [log('new', 'outer-wilds', '2026-12-06'), log('mid', 'outer-wilds', '2026-11-25'), log('ancient', 'outer-wilds', '2025-01-01')]);
  assert.deepEqual(
    next?.pages.map((page) => page.entries.map((item) => item.id)),
    [['a', 'new', 'b'], ['mid', 'c']],
  );
  assert.equal(next?.pages[0].entries[1].game, outerWilds);
  assert.deepEqual(next?.pageParams, diary.pageParams);
});

test('diaryWith keeps an edited registro that was the oldest one loaded', () => {
  const diary = pages({ entries: [entry(log('a', 'celeste', '2026-12-08'), celeste), entry(log('x', 'outer-wilds', '2026-11-10'), outerWilds)], hasMore: true });
  const next = diaryWith(diary, outerWilds.id, null, [{ ...log('x', 'outer-wilds', '2026-11-10'), rating: 8 }]);
  assert.deepEqual(next?.pages[0].entries.map((item) => [item.id, item.rating]), [['a', null], ['x', 8]]);
});

test('diaryWith cannot show registros of a game it does not know', () => {
  assert.equal(diaryWith(pages({ entries: [], hasMore: false }), outerWilds.id, null, [log('x', 'outer-wilds', '2026-12-01')]), null);
  assert.deepEqual(diaryWith(pages({ entries: [], hasMore: false }), outerWilds.id, null, [])?.pages, [{ entries: [], hasMore: false }]);
});

test('a demo save fills the demo shelves and diary and patches the cached ones', async () => {
  const demo = session({ userId: 'demo-user', isDemo: true });
  const client = new QueryClient();
  const toasts: Toast[] = [];
  const actions = registroActions({ ...demo, notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined } }, client);
  client.setQueryData<ShelfEntry[]>(keys.shelves(demo), []);
  client.setQueryData<GameMarksSnapshot>(keys.marks(demo), { status: [['hades', 'finished']], favorites: [] });
  client.setQueryData(profileKeys.logs(demo, 'demo-user', null), pages({ entries: [], hasMore: false }));
  await actions.act(celeste, 'start');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(client.getQueryData<GameMarksSnapshot>(keys.marks(demo))?.status, [['hades', 'finished'], ['celeste', 'playing']]);
  assert.deepEqual(client.getQueryData<ShelfEntry[]>(keys.shelves(demo))?.map((item) => [item.game.id, item.status]), [['celeste', 'playing']]);
  assert.deepEqual(client.getQueryData<InfiniteData<DiaryPage>>(profileKeys.logs(demo, 'demo-user', null))?.pages[0].entries.map((item) => item.game_id), ['celeste']);
  assert.ok(demoShelves().some((item) => item.game.id === 'celeste' && item.status === 'playing'));
  assert.ok(demoDiary().entries.some((item) => item.game_id === 'celeste'));
  assert.equal(toasts.length, 1);
  client.clear();
});

test('a saved registro refreshes club progress, badges, the friends feed and own stats but not the patched shelves', async () => {
  const { client: supabase, writes } = statusesClient();
  const live = session({ dataPort: () => createSupabaseDataPort(supabase) });
  const client = new QueryClient();
  const actions = registroActions(live, client);
  const other = session({ dataClient: createDataClient({ clubId: 'club-2' }) });
  const seeded = [
    keys.classProgress(live, 'celeste', '2026-12', false),
    keys.clubBadges(live, 'club-2'),
    keys.classProgress(other, 'hades', '2026-11', true),
    keys.exploreFriends(live),
    [...keys.stats(live, 'user-1'), 'live'],
    keys.shelves(live),
    keys.cycles(live),
  ];
  for (const key of seeded) client.setQueryData(key, []);
  client.setQueryData<GameRegistros>(keys.registros(live, celeste.id), { status: null, registros: [] });
  assert.equal(await actions.setWant(celeste, true, { quiet: true }), true);
  assert.deepEqual(writes, ['upsert']);
  const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  assert.deepEqual(seeded.map(stale), [true, true, true, true, true, false, false]);
  assert.deepEqual(client.getQueryData<ShelfEntry[]>(keys.shelves(live))?.map((item) => item.game.id), ['celeste']);
  client.clear();
});

test('a registro saved by id alone refetches the shelves it could not patch', async () => {
  const { client: supabase } = statusesClient();
  const live = session({ dataPort: () => createSupabaseDataPort(supabase) });
  const client = new QueryClient();
  client.setQueryData<ShelfEntry[]>(keys.shelves(live), []);
  client.setQueryData<GameRegistros>(keys.registros(live, 'unknown-game'), { status: null, registros: [] });
  await registroActions(live, client).setWant('unknown-game', true, { quiet: true });
  assert.equal(client.getQueryState(keys.shelves(live))?.isInvalidated, true);
  client.clear();
});

test('a save while the shelves are still loading for the first time does not let that older answer stay', async () => {
  const { client: supabase } = statusesClient();
  const live = session({ dataPort: () => createSupabaseDataPort(supabase) });
  const client = new QueryClient();
  const answers: ((entries: ShelfEntry[]) => void)[] = [];
  const loading = client.fetchQuery({ queryKey: keys.shelves(live), queryFn: () => new Promise<ShelfEntry[]>((done) => void answers.push(done)) });
  client.setQueryData<GameRegistros>(keys.registros(live, celeste.id), { status: null, registros: [] });
  await registroActions(live, client).setWant(celeste, true, { quiet: true });
  answers[0]([]);
  await loading.catch(() => undefined);
  assert.equal(client.getQueryData(keys.shelves(live)), undefined);
  assert.equal(client.getQueryState(keys.shelves(live))?.fetchStatus, 'idle');
  client.clear();
});

test('a registro saved by id finds the game in the cached game page', async () => {
  const { client: supabase } = statusesClient();
  const live = session({ dataPort: () => createSupabaseDataPort(supabase) });
  const client = new QueryClient();
  client.setQueryData<ShelfEntry[]>(keys.shelves(live), []);
  client.setQueryData(keys.game(live, celeste.id), { ...celeste, duration_hours: null, description: null });
  client.setQueryData<GameRegistros>(keys.registros(live, celeste.id), { status: null, registros: [] });
  await registroActions(live, client).setWant(celeste.id, true, { quiet: true });
  assert.deepEqual(client.getQueryData<ShelfEntry[]>(keys.shelves(live))?.map((item) => item.game.title), ['Celeste']);
  assert.equal(client.getQueryState(keys.shelves(live))?.isInvalidated, false);
  client.clear();
});

test('a failed save puts the shelves and the registros back', async () => {
  const { client: supabase } = statusesClient({ code: '42501', message: 'denied' });
  const live = session({ dataPort: () => createSupabaseDataPort(supabase) });
  const client = new QueryClient();
  const toasts: Toast[] = [];
  const actions = registroActions({ ...live, notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined } }, client);
  client.setQueryData<ShelfEntry[]>(keys.shelves(live), []);
  client.setQueryData<GameRegistros>(keys.registros(live, celeste.id), { status: null, registros: [] });
  assert.equal(await actions.setWant(celeste, true, { quiet: true }), false);
  assert.deepEqual(client.getQueryData<ShelfEntry[]>(keys.shelves(live)), []);
  assert.deepEqual(client.getQueryData<GameRegistros>(keys.registros(live, celeste.id)), { status: null, registros: [] });
  assert.equal(toasts.at(-1)?.tone, 'error');
  client.clear();
});

test('“Já joguei” and finishing the club game announce an achievement; finishing another game does not', async () => {
  const demo = session({ userId: 'demo-user', isDemo: true });
  const client = new QueryClient();
  const toasts: Toast[] = [];
  const actions = registroActions({ ...demo, notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined } }, client);
  const save = async (game: DiaryGame, action: 'add' | 'finish', latest: GameLog | null) => {
    const form = actionForm(action, { latest, newId: `${game.id}-${action}`, today: '2026-12-13', visibility: 'public' });
    actions.saveForm(game, form, { status: latest?.status_after ?? null, registros: latest ? [latest] : [] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return toasts.at(-1)!;
  };
  const playing = (game: DiaryGame): GameLog => ({ ...log(`${game.id}-open`, game.id, '2026-12-01'), status_after: 'playing' });
  client.setQueryData<CycleState>(keys.cycles(demo), { months: [], activeMonth: '', cycles: [{ game_id: celeste.id, status: 'active' } as CycleState['cycles'][number]] });

  const played = await save(outerWilds, 'add', null);
  assert.equal(played.message, achievementLabels.played);
  assert.deepEqual(played.achievement, { game: 'Outer Wilds', image: null });
  assert.equal(typeof played.undo, 'function');
  assert.equal((await save(celeste, 'finish', playing(celeste))).message, achievementLabels.club);
  const other = await save(outerWilds, 'finish', playing(outerWilds));
  assert.equal(other.message, registroMessages.saved);
  assert.equal(other.achievement, undefined);
  client.removeQueries({ queryKey: keys.cycles(demo) });
  assert.equal((await save(demoCycleGame, 'finish', playing(demoCycleGame))).message, achievementLabels.club);
  client.clear();
});
