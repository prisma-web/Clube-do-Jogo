import test from "node:test";
import assert from "node:assert/strict";
import { reviewFingerprint } from "./review.mjs";
import { applyReviewDecision } from "./review-apply.mjs";
import { selectReviewApplications, reviewApplicationKey, main } from "./apply-review-batch.mjs";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const game = () => ({ id: "97431c5e-19e9-53c7-ac5f-a44d485530c8", qid: "Q59756366", title: "Hades",
  description: "Synopsis", platforms: ["PC"], screenshot_urls: [], provenance: {} });
const decision = (g, extra = {}) => ({ gameId: g.id, fingerprint: reviewFingerprint(g), status: "incomplete", note: "No verified candidate",
  reviewer: { kind: "llm", name: "Codex", model: "luna", effort: "high", executionId: "test-execution" },
  evidence: [{ kind: "source", source: "https://www.supergiantgames.com/games/hades/", note: "Inspected source" }], proposals: {}, ...extra });
const record = (d) => ({ decision: d, source: "decisions-1.json" });

test("selects only latest review, stale latest never revives older usable decision", () => {
  const g = game(), old = decision(g), latest = decision(g, { fingerprint: "stale", note: "New review" });
  const report = selectReviewApplications([record(old), record(latest)], [g]);
  assert.equal(report.selected.length, 0); assert.equal(report.stale.length, 1);
});
test("incomplete and dismissed are recordable; unknown identity rejected", () => {
  const g = game();
  for (const status of ["approved", "incomplete", "dismissed"])
    assert.equal(selectReviewApplications([record(decision(g, { status }))], [g]).selected.length, 1);
  assert.equal(selectReviewApplications([record(decision(g, { gameId: "other" }))], [g]).rejected.length, 1);
});
test("completed reviews skip, failed checkpoint does not retry, pending checkpoint can resume", async () => {
  const g = game(), d = decision(g), records = [record(d)];
  const attempts = { [reviewApplicationKey(d)]: { status: "failed" } };
  assert.equal(selectReviewApplications(records, [g], attempts).skippedAttempted.length, 1);
  attempts[reviewApplicationKey(d)].status = "pending";
  assert.equal(selectReviewApplications(records, [g], attempts).selected.length, 1);
  await applyReviewDecision(g, d, {});
  assert.equal(selectReviewApplications(records, [g], attempts).skippedApplied.length, 1);
});
test("new execution is eligible despite a failed previous review and scope excludes other rows", () => {
  const g = game(), old = decision(g), newer = decision(g, { reviewer: { ...old.reviewer, executionId: "new-execution" } });
  assert.equal(selectReviewApplications([record(newer)], [g], { [reviewApplicationKey(old)]: { status: "failed" } }).selected.length, 1);
  assert.equal(selectReviewApplications([record(newer)], [{ ...g, id: "first" }, g], {}, 1).rejected.length, 1);
});
test("default CLI is read-only and reports malformed sidecars", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-apply-batch-test-"));
  try {
    const g = game(), body = JSON.stringify({ games: [g] });
    await writeFile(join(dir, "catalog.json"), body); await mkdir(join(dir, "review"));
    await writeFile(join(dir, "review", "decisions-1-valid.json"), JSON.stringify({ schema: 1, decisions: [decision(g)] }));
    await writeFile(join(dir, "review", "decisions-2-bad.json"), "invalid JSON");
    const before = await readdir(join(dir, "review"));
    const result = await main(["--dir", dir]);
    assert.equal(result.dryRun, true); assert.equal(result.selected, 1); assert.equal(result.rejectedFiles.length, 1);
    assert.deepEqual(await readdir(join(dir, "review")), before);
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), body);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("closed cohort ignores other games' decisions and rejects changed identity", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-cohort-apply-test-"));
  try {
    const g = game(), other = { ...game(), id: "00000000-0000-4000-8000-000000000001", qid: "Q1" };
    await writeFile(join(dir, "catalog.json"), JSON.stringify({ games: [other, g] }));
    await mkdir(join(dir, "review"));
    await writeFile(join(dir, "review", "decisions-1-valid.json"), JSON.stringify({ schema: 1, decisions: [decision(other), decision(g)] }));
    const manifest = join(dir, "cohort.json");
    await writeFile(manifest, JSON.stringify({ schema: 1, games: [g] }));
    const report = await main(["--dir", dir, "--ids-file", manifest, "--limit", "1"]);
    assert.equal(report.selected, 1);
    assert.equal(report.rejected.length, 0);
    await writeFile(manifest, JSON.stringify({ schema: 1, games: [{ ...g, qid: "Q99" }] }));
    await assert.rejects(main(["--dir", dir, "--ids-file", manifest]), /changed_cohort_identity/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
