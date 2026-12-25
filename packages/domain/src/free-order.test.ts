import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeOrderCompare, isPlaced, placementMap, placementsAfterMove, withPlacements, type ShelfPlacement } from './free-order';

const item = (id: string, updated_at = '2026-12-01T10:00:00+00:00') => ({ game: { id }, updated_at });
const placed = (game_id: string, position: number, placed_at = '2026-12-10T10:00:00+00:00'): ShelfPlacement => ({ game_id, position, placed_at });
const ids = (items: ReadonlyArray<{ game: { id: string } }>) => items.map(({ game }) => game.id);
const sorted = (items: ReturnType<typeof item>[], rows: ShelfPlacement[]) => ids([...items].sort(freeOrderCompare(placementMap(rows))));

test('placed games follow their position; games without one sit on top, newest first', () => {
  const items = [item('a', '2026-12-01T10:00:00+00:00'), item('b', '2026-12-02T10:00:00+00:00'), item('c', '2026-12-03T10:00:00+00:00'), item('d')];
  assert.deepEqual(sorted(items, []), ['c', 'b', 'a', 'd']);
  assert.deepEqual(sorted(items, [placed('a', 1), placed('d', 2)]), ['c', 'b', 'a', 'd']);
  assert.deepEqual(sorted(items, [placed('a', 2), placed('d', 1), placed('b', 3), placed('c', 0.5)]), ['c', 'd', 'a', 'b']);
});

test('a game that came back to the shelf after it was placed counts as new again', () => {
  const back = item('a', '2026-12-20T10:00:00+00:00');
  assert.equal(isPlaced(placed('a', 1), back.updated_at), false);
  assert.equal(isPlaced(placed('a', 1), '2026-12-10T10:00:00.000001+00:00'), true);
  assert.deepEqual(sorted([item('b'), back, item('c')], [placed('a', 1), placed('b', 2), placed('c', 3)]), ['a', 'b', 'c']);
  assert.deepEqual(sorted([item('b'), item('a', '2026-12-20T10:00:00+00:00'), item('c')], [placed('a', 5), placed('b', 2), placed('c', 3)]), ['a', 'b', 'c']);
});

test('moving a game between placed neighbours writes only that game, halfway between them', () => {
  const rows = placementMap([placed('a', 1), placed('b', 2), placed('c', 3)]);
  assert.deepEqual(placementsAfterMove([item('a'), item('c'), item('b')], 'c', rows), [{ game_id: 'c', position: 1.5 }]);
  assert.deepEqual(placementsAfterMove([item('c'), item('a'), item('b')], 'c', rows), [{ game_id: 'c', position: 0 }]);
  assert.deepEqual(placementsAfterMove([item('b'), item('c'), item('a')], 'a', rows), [{ game_id: 'a', position: 4 }]);
  assert.deepEqual(placementsAfterMove([item('a')], 'a', new Map()), [{ game_id: 'a', position: 1 }]);
  assert.deepEqual(placementsAfterMove([item('a'), item('b')], 'x', rows), []);
});

test('games added meanwhile get places above the placed ones, keeping where they were shown', () => {
  const rows = placementMap([placed('a', 1), placed('b', 2)]);
  const order = [item('n2'), item('n1'), item('a'), item('b')];
  const writes = placementsAfterMove([order[0], order[2], order[1], order[3]], 'a', rows);
  assert.deepEqual(writes, [
    { game_id: 'n2', position: 0 },
    { game_id: 'n1', position: 1 },
    { game_id: 'a', position: 0.5 },
  ]);
  const after = withPlacements(rows, writes, '2026-12-11T10:00:00+00:00');
  assert.deepEqual(sorted([item('a'), item('b'), item('n1'), item('n2')], [...after.values()]), ['n2', 'a', 'n1', 'b']);
  assert.deepEqual(placementsAfterMove([item('n1'), item('n2')], 'n1', new Map()), [{ game_id: 'n2', position: 1 }, { game_id: 'n1', position: 0 }]);
});

test('when there is no room left between two places, or the order is not the shown one, the whole shelf is renumbered', () => {
  const tight = placementMap([placed('a', 1), placed('b', 1 + 1e-10), placed('c', 3)]);
  assert.deepEqual(placementsAfterMove([item('a'), item('c'), item('b')], 'c', tight), [
    { game_id: 'a', position: 1 },
    { game_id: 'c', position: 2 },
    { game_id: 'b', position: 3 },
  ]);
  const shuffled = placementMap([placed('a', 3), placed('b', 1)]);
  assert.deepEqual(placementsAfterMove([item('a'), item('b'), item('c')], 'c', shuffled), [
    { game_id: 'a', position: 1 },
    { game_id: 'b', position: 2 },
    { game_id: 'c', position: 3 },
  ]);
  const looseInTheMiddle = placementMap([placed('a', 1)]);
  assert.deepEqual(ids(placementsAfterMove([item('a'), item('n'), item('c')], 'c', looseInTheMiddle).map((write) => ({ game: { id: write.game_id } }))), ['a', 'n', 'c']);
});
