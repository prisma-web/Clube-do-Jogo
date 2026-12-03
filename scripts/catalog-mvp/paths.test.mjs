import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toStoredPath, fromStoredPath, legacyRelative, portableDecision } from "./paths.mjs";
import { decisionDigest, legacyDecisionDigest, alreadyApplied } from "./review-apply.mjs";
import { reviewApplicationKey, legacyReviewApplicationKey, selectReviewApplications } from "./apply-review-batch.mjs";
import { reviewFingerprint } from "./review.mjs";
import { main as migrate, portableJson } from "./migrate-portable-paths.mjs";

const legacy = "/home/old/Projects/Code/.local/catalog-mvp/review/runs/1-abc/contact-sheets/covers-001.webp";

test("stored paths are data-dir relative; legacy absolute paths from another machine still resolve", () => {
  const dir = "/srv/data/.local/catalog-mvp";
  assert.equal(toStoredPath(`${dir}/review/batch-1.json`, dir), "review/batch-1.json");
  assert.equal(toStoredPath("/elsewhere/input.webp", dir), "/elsewhere/input.webp");
  assert.equal(toStoredPath(legacy, dir), "review/runs/1-abc/contact-sheets/covers-001.webp");
  assert.equal(toStoredPath("review/x.json", dir), "review/x.json");
  assert.equal(fromStoredPath("review/x.json", dir), `${dir}/review/x.json`);
  assert.equal(fromStoredPath(legacy, dir), `${dir}/review/runs/1-abc/contact-sheets/covers-001.webp`);
  assert.equal(fromStoredPath("/elsewhere/input.webp", dir), "/elsewhere/input.webp");
  assert.equal(legacyRelative("https://example.com/.local/catalog-mvp/x"), null);
  assert.equal(legacyRelative("/a/.local/catalog-mvp/../../etc/passwd"), null);
});

test("decision digests and apply keys do not depend on the machine that wrote evidence paths", () => {
  const decision = { gameId: "g", fingerprint: "f", status: "dismissed", note: "ok", visualInspected: true,
    reviewer: { kind: "llm", name: "Codex CLI", model: "m", effort: "high", executionId: "e" },
    evidence: [{ kind: "visual", source: legacy, note: "cover matches" }, { kind: "source", source: "https://x.test/a", note: "n" }], proposals: {} };
  const portable = portableDecision(decision);
  assert.equal(portable.evidence[0].source, "review/runs/1-abc/contact-sheets/covers-001.webp");
  assert.equal(portable.evidence[1].source, "https://x.test/a");
  assert.equal(decisionDigest(decision), decisionDigest(portable));
  assert.equal(decisionDigest(portable), legacyDecisionDigest(portable));
  assert.notEqual(legacyDecisionDigest(decision), decisionDigest(decision));
  assert.equal(reviewApplicationKey(decision), legacyReviewApplicationKey(portable));
});

test("unmigrated applied reviews and attempts are still recognised (tolerant reading)", () => {
  const game = { id: "a0000000-0000-4000-8000-000000000001", qid: "Q1", title: "Game", platforms: ["PC"], provenance: {} };
  const decision = { gameId: game.id, fingerprint: reviewFingerprint(game), status: "dismissed", note: "fine", visualInspected: true,
    reviewer: { kind: "llm", name: "Codex CLI", model: "m", effort: "high", executionId: "e" },
    evidence: [{ kind: "visual", source: legacy, note: "matches" }], proposals: {} };
  game.provenance.llmRefinementHistory = [{ inputFingerprint: decision.fingerprint, outputFingerprint: reviewFingerprint(game),
    reviewer: decision.reviewer, decisionDigest: legacyDecisionDigest(decision), issues: [] }];
  assert.equal(alreadyApplied(game, decision), true);
  assert.equal(alreadyApplied(game, portableDecision(decision)), false, "legacy digest + migrated sidecar needs the migration");
  const other = { ...decision, gameId: "a0000000-0000-4000-8000-000000000002" };
  const games = [{ ...game, id: other.gameId, provenance: {} }];
  const report = selectReviewApplications([{ decision: other }], games,
    { [legacyReviewApplicationKey(other)]: { status: "failed" } });
  assert.equal(report.skippedAttempted.length, 1);
});

test("migration rewrites paths and hashes consistently, keeps fingerprints and is idempotent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-portable-"));
  try {
    await mkdir(join(dir, "review", "runs", "1-abc"), { recursive: true });
    const game = { id: "a0000000-0000-4000-8000-000000000001", qid: "Q1", title: "Game", platforms: ["PC"], provenance: {} };
    const decision = { gameId: game.id, fingerprint: reviewFingerprint(game), status: "dismissed", note: "fine", visualInspected: true,
      reviewer: { kind: "llm", name: "Codex CLI", model: "m", effort: "high", executionId: "e" },
      evidence: [{ kind: "visual", source: legacy, note: "matches" }], proposals: {} };
    const entry = { inputFingerprint: decision.fingerprint, outputFingerprint: reviewFingerprint(game), reviewer: decision.reviewer,
      decisionDigest: legacyDecisionDigest(decision), evidence: decision.evidence, issues: [] };
    game.provenance.llmRefinement = entry; game.provenance.llmRefinementHistory = [entry];
    await writeFile(join(dir, "catalog.json"), JSON.stringify({ schema: 1, games: [game], jobs: [] }));
    await writeFile(join(dir, "review", "decisions-1-x.json"), JSON.stringify({ schema: 1, decisions: [decision] }, null, 2));
    await writeFile(join(dir, "review", "runs", "1-abc", "execution.json"), JSON.stringify({ imagePaths: [legacy], error: `ENOENT ${legacy}` }, null, 2));
    await writeFile(join(dir, "review", "apply-state.json"), JSON.stringify({ schema: 1, attempts: {
      [legacyReviewApplicationKey(decision)]: { status: "completed", batchPath: "/old/.local/catalog-mvp/review/apply-input-1.json" } } }, null, 2));
    await writeFile(join(dir, "platform-cohort-state.json"), JSON.stringify({ manifest: "/old/.local/catalog-mvp/platform-cohort-649.json" }));
    const log = console.log; console.log = () => {};
    let dry, done, again;
    try {
      dry = await migrate(["--dir", dir]);
      assert.match(await readFile(join(dir, "catalog.json"), "utf8"), /\/home\/old/, "dry run writes nothing");
      done = await migrate(["--dir", dir, "--execute"]);
      again = await migrate(["--dir", dir, "--execute"]);
    } finally { console.log = log; }
    assert.equal(dry.filesChanged, done.filesChanged);
    assert.equal(again.filesChanged, 0);
    const catalog = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    const sidecar = JSON.parse(await readFile(join(dir, "review", "decisions-1-x.json"), "utf8")).decisions[0];
    assert.equal(sidecar.evidence[0].source, "review/runs/1-abc/contact-sheets/covers-001.webp");
    assert.equal(alreadyApplied(catalog.games[0], sidecar), true);
    assert.equal(catalog.games[0].provenance.llmRefinement.evidence[0].source, sidecar.evidence[0].source);
    const state = JSON.parse(await readFile(join(dir, "review", "apply-state.json"), "utf8"));
    assert.deepEqual(Object.keys(state.attempts), [reviewApplicationKey(sidecar)]);
    assert.equal(Object.values(state.attempts)[0].batchPath, "review/apply-input-1.json");
    const execution = JSON.parse(await readFile(join(dir, "review", "runs", "1-abc", "execution.json"), "utf8"));
    assert.deepEqual(execution.imagePaths, ["review/runs/1-abc/contact-sheets/covers-001.webp"]);
    assert.match(execution.error, /\/home\/old/, "free text (errors, notes) is preserved verbatim");
    assert.equal(JSON.parse(await readFile(join(dir, "platform-cohort-state.json"), "utf8")).manifest, "platform-cohort-649.json");
    await writeFile(join(dir, "worker.lock"), "1");
    await assert.rejects(migrate(["--dir", dir]), /executor_lock_present/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("portableJson only rewrites whole-string legacy paths", () => {
  const counter = { paths: 0 };
  assert.deepEqual(portableJson({ a: [legacy, `see ${legacy}`, "https://x.test"] }, counter),
    { a: ["review/runs/1-abc/contact-sheets/covers-001.webp", `see ${legacy}`, "https://x.test"] });
  assert.equal(counter.paths, 1);
});
