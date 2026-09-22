import test from "node:test";
import assert from "node:assert/strict";
import { identity, rankGames } from "./rank.mjs";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

test("stable Wikidata-derived UUIDv5; preserves tested IDs and alternate titles", () => {
  assert.equal(identity("Q123"), identity("Q123"));
  assert.match(
    identity("Q123"),
    /^[a-f\d]{8}-[a-f\d]{4}-5[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/,
  );
  assert.notEqual(identity("Q123"), identity("Q124"));
  const [game] = rankGames(
    [{ qid: "Q123", title: "New title", signals: { sitelinks: 20 } }],
    [{ qid: "Q123", title: "Accepted title", id: "preserved" }],
  );
  assert.equal(game.id, "preserved");
  assert.equal(game.title, "Accepted title");
  assert.deepEqual(game.aliases, ["New title"]);
});

test("confirmed redirects keep the existing UUID but same-name remakes remain distinct", () => {
  const rows = [
    { qid: "Q1", title: "Same title", signals: { sitelinks: 50 } },
    { qid: "Q2", title: "Same title", signals: { sitelinks: 40 } },
  ];
  const ranked = rankGames(
    rows,
    [{ qid: "Q9", id: "original-uuid", title: "Same title" }],
    new Date(),
    { Q9: "Q1" },
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].qid, "Q1");
  assert.equal(ranked[0].id, "original-uuid");
  assert.deepEqual(ranked[0].identityAliases.wikidata, ["Q9"]);
  assert.deepEqual(ranked[0].identityAliases.catalogIds, [identity("Q1")]);
  assert.equal(ranked[1].qid, "Q2");
  assert.throws(
    () => rankGames(rows, [], new Date(), { Q1: "Q9", Q9: "Q1" }),
    /Cyclic/,
  );
});

test("versioned seed contains ten thousand distinct identities and preserves the original hundred", async () => {
  const index = JSON.parse(
    gunzipSync(
      await readFile(
        new URL(
          "../../data/catalog/priority-index-20260922.json.gz",
          import.meta.url,
        ),
      ),
    ),
  );
  assert.equal(index.phase, "complete");
  assert.equal(index.games.length, 10000);
  assert.equal(new Set(index.games.map((g) => g.id)).size, 10000);
  assert.equal(new Set(index.games.map((g) => g.qid)).size, 10000);
  const rows = gunzipSync(
    await readFile(
      new URL("../../data/catalog/pilot-20260908.jsonl.gz", import.meta.url),
    ),
  )
    .toString()
    .trim()
    .split("\n")
    .map(JSON.parse)
    .slice(1);
  const originals = rows
    .filter((row) => row.table === "catalog_index")
    .map((row) => JSON.parse(row.rowJson).id);
  assert.equal(originals.length, 100);
  assert.ok(
    originals.every((id) =>
      index.games.slice(0, 1000).some((game) => game.id === id),
    ),
  );
  assert.ok(index.games.some((game) => game.lane === "recent"));
  assert.ok(index.games.some((game) => game.lane === "current"));
  for (const game of index.games) {
    if (game.signals.pageviews7d !== undefined) {
      assert.ok(
        game.signals.pageviewsDays > 0 && game.signals.pageviewsDays <= 7,
      );
      assert.ok(Array.isArray(game.signals.pageviewsWindow));
    }
  }
});

test("historical anchors precede mixed current/recent candidates without duplicate identities", () => {
  const candidates = Array.from({ length: 300 }, (_, index) => ({
    qid: `Q${index + 1}`,
    title: `Game ${index}`,
    signals: { sitelinks: 300 - index },
  }));
  candidates[250].signals.pageviews7d = 1000000;
  candidates[299].signals.earliestPublicationDate = "2027-01-01T00:00:00Z";
  const ranked = rankGames(candidates, [], new Date("2026-09-22"));
  assert.equal(ranked[0].qid, "Q1");
  assert.equal(ranked[199].qid, "Q200");
  assert.equal(ranked[201].qid, "Q251");
  // The least-documented game is not promoted as a famous forthcoming game.
  assert.equal(ranked[203].lane, "historical");
  assert.equal(new Set(ranked.map((g) => g.qid)).size, ranked.length);
  assert.equal(ranked[0].signals.pageviews7d, undefined);
  assert.equal(ranked[0].priority, 10000);
  assert.equal(ranked.at(-1).rank, 300);
});
