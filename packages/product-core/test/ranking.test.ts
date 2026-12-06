import { test } from "node:test";
import assert from "node:assert/strict";
import {
  preferenceRankingScore,
  compareRankingItems,
  legacyPlaytimePoints,
  legacyRankingScore,
} from "../../../apps/web/src/lib/ranking.ts";
import type { Game } from "../../../apps/web/src/lib/types.ts";
test("preference score permits ties and negative results independently of catalog ratings", () => {
  assert.equal(preferenceRankingScore({ would_play: 3, would_not_play: 3 }), 0);
  assert.equal(
    preferenceRankingScore({ would_play: 1, would_not_play: 3 }),
    -2,
  );
  const row = (title: string, yes: number, no: number) => ({
    game: { title } as Game,
    totalPoints: yes - no,
    choiceCounts: { would_play: yes, would_not_play: no },
  });
  const sorted = [
    row("Beta", 2, 1),
    row("Alfa", 2, 1),
    row("Gama", 3, 2),
    row("Delta", 0, 2),
  ].sort(compareRankingItems);
  assert.deepEqual(
    sorted.map((r) => r.game.title),
    ["Gama", "Alfa", "Beta", "Delta"],
  );
});
test("legacy ranking keeps duration boundaries and a finite fallback for unknown catalog data", () => {
  assert.deepEqual(
    [null, 7, 8, 15, 16, 20, 21].map(legacyPlaytimePoints),
    [1, 1, 3, 3, 2, 2, 1],
  );
  assert.equal(
    legacyRankingScore(
      { duration_hours: null, average_rating: null } as Game,
      2,
      0,
    ),
    2,
  );
  assert.equal(
    legacyRankingScore(
      { duration_hours: 10, average_rating: 100 } as Game,
      2,
      1,
    ),
    6,
  );
});
