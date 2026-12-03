import test from "node:test";
import assert from "node:assert/strict";
import { buildCoverage, applyCoverage, augmentIndex } from "./platform-queue.mjs";
import { identity } from "./rank.mjs";
import { selection } from "./platform-selection.mjs";
const row = (qid, title, more = {}) => ({ qid, title, id: identity(qid), rank: Number(qid.slice(1)), priority: 100, ...more });
const list = (...platforms) => ({ version: "test", platforms: platforms.map((titles, i) => ({ id: String(i), name: String(i), titles, sources: [] })) });

test("all requested 24 groups represented, no false PS3 Bloodborne or out-of-window SimCity2000", () => {
  assert.equal(selection.platforms.length, 24);
  assert.equal(new Set(selection.platforms.map((p) => p.id)).size, 24);
  assert.ok(selection.platforms.every((p) => p.titles.length >= 25 && p.sources.length));
  assert.ok(!selection.platforms.find((p) => p.id === "ps3").titles.includes("Bloodborne"));
  assert.ok(!selection.platforms.find((p) => p.id === "pc1995_2005").titles.includes("SimCity 2000"));
});

test("ambiguous remakes remain pending; article proof resolves exact identity", () => {
  const index = { games: [row("Q1", "Same"), row("Q2", "Same")] };
  const catalog = { games: [] };
  assert.equal(buildCoverage(index, catalog, list(["Same"])).totals.pendingEntries, 1);
  const proof = [{ verified: true, requestedTitle: "Same", qid: "Q2", platforms: ["Q10"], instanceOf: ["Q7889"] }];
  assert.deepEqual(buildCoverage(index, catalog, list(["Same"]), proof).ordered, ["Q2"]);
});

test("round-robin, unique multi-platform identities, preserved ready payloads and existing jobs", () => {
  const index = { games: [row("Q1", "A"), row("Q2", "B"), row("Q3", "C"), row("Q4", "D"), row("Q5", "Untouched")] };
  const ready = { ...index.games[0], readiness: "ready", image_url: "cover", revision: 7 };
  const catalog = { games: [ready, { ...index.games[4], readiness: "collected" }], jobs: [{ id: ready.id, priority: 5, status: "done" }, { id: identity("Q5"), priority: 90, status: "queued" }], stats: {}, social: "preserve" };
  const report = buildCoverage(index, catalog, list(["A", "B", "C"], ["D", "B"]));
  assert.deepEqual(report.ordered, ["Q1", "Q4", "Q2", "Q3"]);
  const result = applyCoverage(index, catalog, report);
  assert.equal(result.catalog.games.length, 5);
  assert.deepEqual(result.catalog.games[0], ready);
  assert.deepEqual(result.catalog.jobs[0], catalog.jobs[0]);
  assert.deepEqual(result.catalog.jobs[1], catalog.jobs[1]);
  assert.equal(result.catalog.social, "preserve");
  assert.equal(result.catalog.stats.ready, 1);
  assert.equal(result.catalog.jobs.find((j) => j.id === identity("Q4")).priority, 19999);
  assert.deepEqual(applyCoverage(result.index, result.catalog, report), result);
  assert.equal(index.games[0].priority, 100);
});

test("no fabricated identity on unresolved title and no reuse of colliding UUID", () => {
  const index = { games: [row("Q1", "Known")] };
  const catalog = { games: [], jobs: [], stats: {} };
  const report = buildCoverage(index, catalog, list(["Unknown"]));
  assert.equal(applyCoverage(index, catalog, report).catalog.games.length, 0);
  const collision = { games: [{ id: identity("Q1"), qid: "Q9" }], jobs: [], stats: {} };
  assert.throws(() => applyCoverage(index, collision, buildCoverage(index, collision, list(["Known"]))), /identity_collision/);
});

test("identity additions preserve catalog UUID and reject unverified/malformed evidence", () => {
  const proof = { verified: true, qid: "Q3", title: "Third", article: "Third", requestedTitle: "Third", platforms: ["Q10"], instanceOf: ["Q7889"], source: "https://en.wikipedia.org/wiki/Third" };
  const index = augmentIndex({ games: [row("Q1", "First")] }, { games: [{ qid: "Q3", id: "preserved" }] }, [proof]);
  assert.equal(index.games[1].id, "preserved");
  assert.equal(augmentIndex(index, { games: [] }, [proof]).games.length, 2);
  assert.equal(augmentIndex({ games: [] }, { games: [] }, [{ ...proof, platforms: [] }]).games.length, 0);
  assert.equal(augmentIndex({ games: [] }, { games: [] }, [{ ...proof, instanceOf: ["Q7058673"] }]).games.length, 0);
});
