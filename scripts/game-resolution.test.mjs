import test from "node:test";
import assert from "node:assert/strict";
import { resolveCatalogGame } from "../apps/web/src/lib/game-resolution.ts";
const game = { id: "app-id", title: "Stored game" };
const source = (changes = {}) => ({
  existing: async () => null,
  canonicalId: async () => null,
  catalog: async () => null,
  project: async () => null,
  reportFailure: () => {},
  ...changes,
});
test("direct catalog link projects a ready game before personal actions need its foreign key", async () => {
  const calls = [];
  const result = await resolveCatalogGame(
    "canonical-id",
    source({
      catalog: async (id) => ({ ...game, id, revision: 4 }),
      project: async (candidate) => {
        calls.push(candidate);
        return { ...game, id: candidate.id };
      },
    }),
  );
  assert.equal(result.state, "ready");
  assert.equal(result.game.id, "canonical-id");
  assert.equal(result.stale, false);
  assert.equal(calls[0].revision, 4);
});
test("existing domain identity is mapped before refreshing and remains intact", async () => {
  const result = await resolveCatalogGame(
    game.id,
    source({
      existing: async () => game,
      canonicalId: async () => "source-id",
      catalog: async (id) => {
        assert.equal(id, "source-id");
        return { id, revision: 5 };
      },
      project: async () => ({ ...game, title: "Updated synopsis/title" }),
    }),
  );
  assert.equal(result.game.id, game.id);
  assert.equal(result.game.title, "Updated synopsis/title");
});
test("a source failure preserves existing data but does not invent a missing record", async () => {
  let failures = 0;
  const failing = source({
    catalog: async () => {
      throw Error("offline");
    },
    reportFailure: () => failures++,
  });
  assert.equal((await resolveCatalogGame("new", failing)).state, "unavailable");
  const retained = await resolveCatalogGame(game.id, {
    ...failing,
    existing: async () => game,
  });
  assert.equal(retained.stale, true);
  assert.equal(retained.game, game);
  assert.equal(failures, 2);
});
test("missing records/edition collisions are explicit and RLS errors never reach projection", async () => {
  assert.equal(
    (await resolveCatalogGame("missing", source())).state,
    "not_found",
  );
  assert.equal(
    (
      await resolveCatalogGame(
        "collision",
        source({ catalog: async () => ({ id: "candidate" }) }),
      )
    ).state,
    "identity_conflict",
  );
  let projected = false;
  await assert.rejects(
    resolveCatalogGame(
      "private",
      source({
        existing: async () => {
          throw Error("RLS denied");
        },
        project: async () => {
          projected = true;
          return game;
        },
      }),
    ),
    /RLS denied/,
  );
  assert.equal(projected, false);
});
