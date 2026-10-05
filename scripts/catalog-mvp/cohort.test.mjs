import test from "node:test";
import assert from "node:assert/strict";
import { validateCohort, inCohort } from "./cohort.mjs";
import { cohortPlan, executionPolicy, main } from "./platform-cohort.mjs";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const games = [1, 2, 3].map(n => ({ id: id(n), qid: `Q${n}`, title: `Game ${n}`, provenance: {} }));
const manifest = { schema: 1, games: [games[0], games[1]] };
test("automatic mode validates deadline and never restarts after its deadline", async () => {
  assert.equal(executionPolicy({ "no-llm": true, "stop-at": "2026-10-05T06:00:00-03:00" }, Date.parse("2026-10-05T08:00:00Z")).noLlm, true);
  assert.equal(executionPolicy({ "stop-at": "2026-10-05T06:00:00-03:00" }, Date.parse("2026-10-05T09:00:00Z")).expired, true);
  assert.throws(() => executionPolicy({ "stop-at": "invalid" }), /invalid_stop_at/);
  // Returns before even opening a catalog or spawning a worker.
  await main(["--dir", "/nonexistent-catalog-test", "--no-llm", "--execute", "--stop-at", "2020-01-01T00:00:00Z"]);
});
test("no-LLM completed cohort leaves visual review pending without launching it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-automatic-test-"));
  try {
    const g = { ...games[0], description: "Populated", readiness: "ready", provenance: { mediaRefinement: { version: 3 } } };
    await writeFile(join(dir, "catalog.json"), JSON.stringify({ games: [g], jobs: [] }));
    await writeFile(join(dir, "platform-cohort-649.json"), JSON.stringify({ schema: 1, games: [g] }));
    await main(["--dir", dir, "--no-llm", "--execute"]);
    const state = JSON.parse(await readFile(join(dir, "platform-cohort-state.json"), "utf8"));
    assert.equal(state.status, "automatic_processed");
    assert.equal(state.model, null);
    assert.deepEqual(state.unreviewed, [g.id]);
    assert.equal((await readdir(dir)).includes("review"), false);
    assert.equal((await readdir(dir)).includes("platform-cohort.lock"), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("cohort validates frozen UUID/QID identity and excludes unrelated entries", () => {
  const ids = validateCohort(manifest, games);
  assert.equal(ids.size, 2);
  assert.deepEqual(inCohort(games, ids), games.slice(0, 2));
  assert.throws(() => validateCohort({ ...manifest, games: [games[0], games[0]] }, games), /duplicate/);
  assert.throws(() => validateCohort(manifest, [{ ...games[0], qid: "Q99" }, games[1]]), /changed/);
  assert.throws(() => validateCohort({ schema: 1, games: [] }, games), /invalid_cohort/);
});
test("closed rollout respects retry cooldown, V3 and previous attempts", () => {
  const ids = validateCohort(manifest, games);
  const catalog = { games: structuredClone(games), jobs: games.map(g => ({ id: g.id, status: "queued" })) };
  assert.deepEqual(cohortPlan(catalog, ids).collect, [id(1), id(2)]);
  catalog.jobs[0] = { id: id(1), status: "retry", nextAttemptAt: new Date(2000).toISOString() };
  assert.deepEqual(cohortPlan(catalog, ids, {}, 1000).collect, [id(2)]);
  catalog.games[1].description = "Collected synopsis";
  assert.deepEqual(cohortPlan(catalog, ids, {}, 1000).refine, [id(2)]);
  assert.deepEqual(cohortPlan(catalog, ids, { [id(2)]: { refined: true } }).refine, []);
  catalog.games[1].provenance.mediaRefinement = { version: 3 };
  assert.equal(cohortPlan(catalog, ids).v3, 1);
  assert.deepEqual(cohortPlan(catalog, ids).refine, []);
  catalog.games[1].provenance.mediaRefinement.issues = ["Stopped"];
  assert.deepEqual(cohortPlan(catalog, ids).refine, [id(2)]);
});
