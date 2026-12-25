import assert from 'node:assert/strict';
import test from 'node:test';
import { listCoverSummary, listOrderOf, renumberListEntries, sameListOrder, sortListEntries, withListEntry, withoutListEntry, type ListOrder } from './lists';

const entry = (id: string, position: number) => ({ game: { id }, position, note: null as string | null });

test('renumberListEntries numbers items from 1 in their current order', () => {
  assert.deepEqual(
    renumberListEntries([entry('b', 7), entry('a', 2)]).map((item) => [item.game.id, item.position]),
    [
      ['b', 1],
      ['a', 2],
    ],
  );
});

test('sameListOrder compares game ids position by position', () => {
  assert.equal(sameListOrder([entry('a', 1), entry('b', 2)], [entry('a', 5), entry('b', 9)]), true);
  assert.equal(sameListOrder([entry('b', 1), entry('a', 2)], [entry('a', 1), entry('b', 2)]), false);
  assert.equal(sameListOrder([entry('a', 1)], [entry('a', 1), entry('b', 2)]), false);
});

test('withListEntry appends after the last position, or at a restored position', () => {
  const items = [entry('a', 1), entry('c', 3)];
  const appended = withListEntry(items, { game: { id: 'd' }, note: null });
  assert.deepEqual(appended.entry, entry('d', 4));
  assert.deepEqual(
    appended.items.map((item) => item.game.id),
    ['a', 'c', 'd'],
  );
  const restored = withListEntry(items, { game: { id: 'b' }, note: null }, 2);
  assert.deepEqual(
    restored.items.map((item) => [item.game.id, item.position]),
    [
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ],
  );
  assert.deepEqual(withListEntry([], { game: { id: 'x' }, note: null }).entry, entry('x', 1));
});

test('withListEntry refuses a game already in the list', () => {
  const items = [entry('a', 1)];
  const result = withListEntry(items, { game: { id: 'a' }, note: null });
  assert.equal(result.entry, null);
  assert.deepEqual(result.items, items);
  assert.notEqual(result.items, items);
});

test('withoutListEntry drops the game and keeps the others untouched', () => {
  assert.deepEqual(withoutListEntry([entry('a', 1), entry('b', 2)], 'a'), [entry('b', 2)]);
});

test('listCoverSummary counts every item and keeps the first five covers', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, index) => entry(id, index + 1));
  const summary = listCoverSummary(items);
  assert.equal(summary.item_count, 6);
  assert.deepEqual(
    summary.covers.map((game) => game.id),
    ['a', 'b', 'c', 'd', 'e'],
  );
  assert.deepEqual(listCoverSummary([]), { item_count: 0, covers: [] });
});

test('withListEntry can put a new game on top and push the others down', () => {
  const items = [entry('a', 1), entry('b', 2)];
  const added = withListEntry(items, { game: { id: 'n' }, note: null }, undefined, true);
  assert.deepEqual(added.items.map((item) => [item.game.id, item.position]), [['n', 1], ['a', 2], ['b', 3]]);
  assert.deepEqual(withListEntry([], { game: { id: 'x' }, note: null }, undefined, true).entry, entry('x', 1));
});

test('a list sorts by its own order by default and by the viewer choice otherwise, keeping each position', () => {
  const game = (id: string, title: string, release_year: number | null, position: number, added_at: string) => ({ game: { id, title, release_year }, position, note: null, added_at });
  const items = [game('a', 'Okami', 2006, 1, '2026-03-01'), game('b', 'Chrono Trigger', 1995, 2, '2026-05-01'), game('c', 'Alan Wake', 2010, 3, '2026-04-01')];
  const order = (choice: ListOrder) => sortListEntries(items, choice).map((item) => `${item.game.id}${item.position}`);
  assert.deepEqual(order('free'), ['a1', 'b2', 'c3']);
  assert.deepEqual(order('recent'), ['b2', 'c3', 'a1']);
  assert.deepEqual(order('year'), ['c3', 'a1', 'b2']);
  assert.deepEqual(order('title'), ['c3', 'b2', 'a1']);
  assert.equal(listOrderOf('title'), 'title');
  assert.equal(listOrderOf('rating'), 'free');
  assert.equal(listOrderOf(null), 'free');
});
