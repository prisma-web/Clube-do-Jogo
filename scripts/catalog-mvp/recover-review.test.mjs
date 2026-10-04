import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { reviewFingerprint } from "./review.mjs";

test("recovery preserves raw evidence and requires original identities and current fingerprints", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-recovery-"));
  try {
    const run = join(dir, "review/runs/fixture");
    await mkdir(join(run, "contact-sheets"), { recursive: true });
    const game = { id: "97431c5e-19e9-53c7-ac5f-a44d485530c8", title: "Hades", provenance: {} };
    const save = (path, value) => writeFile(path, JSON.stringify(value));
    await save(join(dir, "catalog.json"), { games: [game] });
    await save(join(run, "execution.json"), { provider: "codex_cli", id: "fixture", model: "test", effort: "high", startedAt: "2026-10-04", games: 1, status: "failed" });
    await save(join(run, "contact-sheets/manifest.json"), { sheets: [{ games: [{ id: game.id, fingerprint: reviewFingerprint(game) }] }] });
    const raw = { schema: 1, decisions: [{ gameId: game.id, fingerprint: reviewFingerprint(game), status: "incomplete", note: "No candidates", visualInspected: false, evidence: [{ kind: "source", source: "https://example.com/game", note: "No gallery available" }], proposals: {} }] };
    await save(join(run, "raw-result.json"), raw);
    const call = (...args) => promisify(execFile)(process.execPath, [resolve("scripts/catalog-mvp/recover-review.mjs"), "--dir", dir, "--run", run, ...args]);
    assert.equal(JSON.parse((await call()).stdout).valid, 1);
    await call("--execute");
    assert.equal((await readdir(join(dir, "review"))).filter((name) => name.startsWith("decisions-")).length, 1);
    assert.deepEqual(JSON.parse(await readFile(join(run, "raw-result.json"))), raw);
    raw.decisions[0].gameId = "unrequested";
    await save(join(run, "raw-result.json"), raw);
    await assert.rejects(call());
    raw.decisions[0].gameId = game.id;
    await save(join(run, "raw-result.json"), raw);
    game.title = "Hades II";
    await save(join(dir, "catalog.json"), { games: [game] });
    await assert.rejects(call(), /stale_batch/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
