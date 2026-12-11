import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient, QueryObserver, type InfiniteData } from '@tanstack/react-query';
import { cachedGameMarks, keys, pagedItems, selectShelfStatus } from '@clube-do-jogo/client';
import { createDataClient, type FavoriteEntry, type ShelfEntry } from '@clube-do-jogo/data';
import type { ExplorePage, GameRegistros, GameStatus } from '@clube-do-jogo/domain';
import { sameCardProps } from '@/components/card-props';
import { collectionItems, type GameEntry } from '@/components/collection-items';

const session = { userId: 'user-1', isDemo: false, sessionEpoch: 1, dataClient: createDataClient() };
const GAMES = 40;

const game = (index: number) => ({ id: `game-${index}`, title: `Game ${index}`, image_url: null, release_year: 2000 + index, platforms: null });
const shelf = (statusOf: (index: number) => GameStatus): ShelfEntry[] =>
  Array.from({ length: GAMES }, (_, index) => ({ game: game(index), status: statusOf(index), updated_at: '2026-12-01T00:00:00Z', rating: null, latestRating: null }));

function watchCards(queryClient: QueryClient, select: ((index: number) => (entries: ShelfEntry[]) => unknown) | null) {
  const renders = new Array<number>(GAMES).fill(0);
  const stops = Array.from({ length: GAMES }, (_, index) => {
    const observer = new QueryObserver<ShelfEntry[], Error, unknown>(queryClient, {
      queryKey: keys.shelves(session),
      enabled: false,
      notifyOnChangeProps: ['data'],
      ...(select ? { select: select(index) } : {}),
    });
    return observer.subscribe(() => {
      renders[index] += 1;
    });
  });
  return { renders, stop: () => stops.forEach((stop) => stop()) };
}

test('marking one game re-renders only that game card, not every card on the screen', async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(keys.shelves(session), shelf(() => 'want'));
  const cards = watchCards(queryClient, (index) => selectShelfStatus(`game-${index}`));
  queryClient.setQueryData(keys.shelves(session), shelf((index) => (index === 7 ? 'playing' : 'want')));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    cards.renders.flatMap((count, index) => (count ? [index] : [])),
    [7],
  );
  assert.equal(cards.renders[7], 1);
  cards.stop();
});

test('a card subscribed to the whole library (the old useGameMarks path) re-renders on every change', async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(keys.shelves(session), shelf(() => 'want'));
  const cards = watchCards(queryClient, null);
  queryClient.setQueryData(keys.shelves(session), shelf((index) => (index === 7 ? 'playing' : 'want')));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(cards.renders.filter(Boolean).length, GAMES);
  cards.stop();
});

test('the quick menu reads marks from the cache when it opens, preferring the game’s own registros', () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(keys.shelves(session), shelf((index) => (index === 1 ? 'finished' : 'want')));
  const favorites: FavoriteEntry[] = [{ game: game(2), position: 0, created_at: '2026-12-01T00:00:00Z' }];
  queryClient.setQueryData(keys.favorites(session), favorites);
  assert.deepEqual(cachedGameMarks(queryClient, session, 'game-1'), { status: 'finished', favorite: false });
  assert.deepEqual(cachedGameMarks(queryClient, session, 'game-2'), { status: 'want', favorite: true });
  queryClient.setQueryData<GameRegistros>(keys.registros(session, 'game-1'), { status: 'playing', registros: [] });
  queryClient.setQueryData<boolean>(keys.favorite(session, 'game-1'), true);
  assert.deepEqual(cachedGameMarks(queryClient, session, 'game-1'), { status: 'playing', favorite: true });
  assert.deepEqual(cachedGameMarks(queryClient, session, 'game-99'), { status: null, favorite: false });
});

test('a card skips re-rendering when its game arrives as a new object with the same content', () => {
  const extra = [{ key: 'note', label: 'Nota', icon: 'sticky-note' as const, onPick: () => undefined }];
  const before = { game: game(1), signedIn: true, meta: 'Jan', extra };
  assert.equal(sameCardProps(before, { ...before, game: { ...game(1) } }), true);
  assert.equal(sameCardProps(before, { ...before, game: { ...game(1), title: 'Renamed' } }), false);
  assert.equal(sameCardProps(before, { ...before, game: { ...game(1), image_url: 'cover.jpg' } }), false);
  assert.equal(sameCardProps(before, { ...before, meta: 'Fev' }), false);
  assert.equal(sameCardProps(before, { ...before, extra: [...extra] }), false);
  assert.equal(sameCardProps(before, { ...before, rank: 1 }), false);
});

test('a collection becomes rows of two for the grid and card rows for the list, with stable keys', () => {
  const entries: GameEntry[] = Array.from({ length: 5 }, (_, index) => ({ game: game(index) }));
  const grid = collectionItems(entries, 'grid');
  assert.deepEqual(
    grid.map((item) => (item.type === 'grid' ? [item.key, item.entries.length] : null)),
    [
      ['game-0', 2],
      ['game-2', 2],
      ['game-4', 1],
    ],
  );
  const list = collectionItems(entries, 'list');
  assert.deepEqual(
    list.map((item) => (item.type === 'row' ? [item.key, item.first, item.last] : null)),
    [
      ['game-0', true, false],
      ['game-1', false, false],
      ['game-2', false, false],
      ['game-3', false, false],
      ['game-4', false, true],
    ],
  );
  assert.deepEqual(
    collectionItems([{ game: game(0), listKey: '2026-01' }], 'grid').map((item) => item.key),
    ['2026-01'],
  );
  assert.deepEqual(collectionItems(entries, 'grid').map((item) => item.key), grid.map((item) => item.key));
});

test('paged search results keep the same array while the pages do not change', () => {
  const data: InfiniteData<ExplorePage<{ id: string }>> = {
    pages: [
      { items: [{ id: 'a' }, { id: 'b' }], hasMore: true },
      { items: [{ id: 'b' }, { id: 'c' }], hasMore: false },
    ],
    pageParams: [0, 2],
  };
  const first = pagedItems(data);
  assert.deepEqual(first, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  assert.equal(pagedItems(data), first);
  assert.notEqual(pagedItems({ ...data }), first);
  assert.equal(pagedItems(undefined), undefined);
});
