import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planRollout, main } from "./refine-batch.mjs";
import { reviewFingerprint } from "./review.mjs";
import { MEDIA_VERSION } from "./media.mjs";

const populated = (id, version = 1) => ({ id, title: id, image_url: "/cover", description: "Synopsis", readiness: "ready", provenance: { mediaRefinement: { version } } });
const snapshot = () => ({ games: [populated("old"), populated("new", MEDIA_VERSION), { id: "queued", title: "Queued", provenance: {}, readiness: "queued" }],
  jobs: [{ id: "old", status: "completed", priority: 10 }, { id: "new", status: "completed", priority: 9 }, { id: "queued", status: "queued", priority: 8 }] });

test("rollout refines only populated older versions and collects until ready target", () => {
  const state = snapshot();
  const plan = planRollout(state, {}, { version: MEDIA_VERSION, targetReady: 3 });
  assert.deepEqual(plan.refine, ["old"]); assert.deepEqual(plan.collect, ["queued"]);
  assert.deepEqual(planRollout(state, {}, { version: MEDIA_VERSION, targetReady: 2 }).collect, []);
  state.games[1].provenance.mediaRefinement.issues = ["Network failed"];
  assert.deepEqual(planRollout(state, {}, { version: MEDIA_VERSION }).refine, ["old"]);
  state.games[1].provenance.mediaRefinement.issues = ["Stopped"];
  assert.deepEqual(planRollout(state, {}, { version: MEDIA_VERSION }).refine, ["old", "new"]);
});
test("checkpoint suppresses failed same-content attempts, but new content can retry", () => {
  const state = snapshot(), attempts = { old: { version: MEDIA_VERSION, outputFingerprint: reviewFingerprint(state.games[0]) } };
  const plan = planRollout(state, attempts, { version: MEDIA_VERSION });
  assert.deepEqual(plan.refine, []); assert.equal(plan.failedRefinement, 1);
  state.games[0].image_url = "/new-cover";
  assert.deepEqual(planRollout(state, attempts, { version: MEDIA_VERSION }).refine, ["old"]);
});
test("future collection retries remain deferred and batches are bounded", () => {
  const state = snapshot(); state.jobs[2].status = "retry"; state.jobs[2].nextAttemptAt = new Date(2000).toISOString();
  const plan = planRollout(state, {}, { targetReady: 5, version: MEDIA_VERSION, now: 1000, refineCount: 1 });
  assert.deepEqual(plan.collect, []); assert.equal(plan.deferred, 1); assert.equal(plan.refine.length, 1);
});
test("rollout dry run does not write checkpoints, lock, catalog or launch a worker", async () => {
  const dir = await mkdtemp(join(tmpdir(), "refine-rollout-test-"));
  try {
    const bytes = JSON.stringify(snapshot()); await writeFile(join(dir, "catalog.json"), bytes);
    await main(["--dir", dir, "--target-ready", "3", "--target-media-version", String(MEDIA_VERSION)]);
    assert.deepEqual(await readdir(dir), ["catalog.json"]); assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), bytes);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
