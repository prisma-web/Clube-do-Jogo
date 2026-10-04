import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { reviewFingerprint } from "./review.mjs";

const run = (dir, input) => spawnSync(process.execPath, ["--max-old-space-size=128",
  "--import", "data:text/javascript,globalThis.fetch%3Dasync()%3D%3E%7Bthrow%20Error('Network%20forbidden%20in%20test')%7D",
  "scripts/catalog-mvp/build.mjs", "apply-review", "--input", input, "--limit", "1"], {
  encoding: "utf8", env: { ...process.env, CATALOG_LOCAL_DIR: dir }, timeout: 10000,
});
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "catalog-apply-review-"));
  const game = { id: "97431c5e-19e9-53c7-ac5f-a44d485530c8", qid: "Q59756366", title: "Hades", aliases: [],
    description: "Preserve synopsis", platforms: ["Nintendo Switch"], genres: ["Roguelike"], release_year: 2020,
    revision: 7, releases: [{ date: "+2020-09-17T00:00:00Z", precision: 11 }], image_url: "/original-cover",
    screenshot_urls: [], trailer_url: "https://www.youtube.com/watch?v=oldvideo123", issues: [], readiness: "ready",
    provenance: { wikidata: "https://www.wikidata.org/wiki/Q59756366", metadataCheckedAt: "2026-09-01T00:00:00Z",
      cover: { width: 720, height: 900 }, trailer: { title: "Hades announcement", discoverySource: "https://www.supergiantgames.com/games/hades/" } } };
  const state = { schema: 1, requests: 0, bytes: 0, cooldowns: {}, games: [game],
    jobs: [{ id: game.id, priority: 100, status: "ready", attempts: 3, nextMetadataAt: "2027-01-01T00:00:00Z" }] };
  const source = "https://www.supergiantgames.com/games/hades/";
  const trailer = { url: "https://www.youtube.com/watch?v=abcdefghijk", source, title: "Hades - Launch Trailer", note: "Official game trailer" };
  const decision = { gameId: game.id, fingerprint: reviewFingerprint(game), status: "approved", note: "Reviewed title and source",
    visualInspected: false, reviewer: { kind: "llm", name: "Codex CLI", model: "luna", effort: "high", executionId: "fixture-review" },
    evidence: [{ kind: "source", source, note: "Title and edition evidence" }], proposals: { trailer } };
  await writeFile(join(dir, "catalog.json"), JSON.stringify(state));
  const input = join(dir, "decision.json");
  await writeFile(input, JSON.stringify({ schema: 1, decisions: [decision] }));
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(trailer.url)}&format=json`;
  const key = createHash("sha256").update(url).digest("hex");
  await mkdir(join(dir, "cache/media"), { recursive: true });
  await writeFile(join(dir, "cache/media", key + ".json"), JSON.stringify({ at: Date.now(), url,
    body: Buffer.from(JSON.stringify({ title: trailer.title, author_name: "Supergiant Games" })).toString("base64") }));
  return { dir, input, game, state, decision, trailer };
}

test("apply-review uses cached evidence, preserves metadata/jobs, records history and revision once", async () => {
  const f = await fixture();
  try {
    const first = run(f.dir, f.input);
    assert.equal(first.status, 0, first.stderr);
    const after = JSON.parse(await readFile(join(f.dir, "catalog.json"), "utf8"));
    assert.equal(after.requests, 0); assert.equal(after.bytes, 0); assert.deepEqual(after.jobs, f.state.jobs);
    const game = after.games[0];
    for (const field of ["id", "qid", "title", "aliases", "description", "platforms", "genres", "release_year", "releases", "image_url", "screenshot_urls"])
      assert.deepEqual(game[field], f.game[field], field);
    assert.equal(game.provenance.metadataCheckedAt, f.game.provenance.metadataCheckedAt);
    assert.equal(game.trailer_url, f.trailer.url); assert.equal(game.revision, 8);
    assert.equal(game.provenance.trailerHistory.length, 1);
    assert.equal(game.provenance.trailerHistory[0].url, f.game.trailer_url);
    assert.equal(game.provenance.llmRefinement.inputFingerprint, f.decision.fingerprint);
    assert.equal(game.provenance.llmRefinement.outputFingerprint, reviewFingerprint(game));
    const second = run(f.dir, f.input);
    assert.equal(second.status, 0, second.stderr);
    const again = JSON.parse(await readFile(join(f.dir, "catalog.json"), "utf8"));
    assert.equal(again.games[0].revision, 8);
    assert.equal(again.games[0].provenance.trailerHistory.length, 1);
    assert.deepEqual(again.jobs, after.jobs); assert.equal(again.requests, 0);
    assert.deepEqual(again.games, after.games, "reapplying the same completed execution is a no-op, not a stale error");
  } finally { await rm(f.dir, { recursive: true, force: true }); }
});

test("apply-review rejects malformed, duplicate and unknown decision batches before changing games", async () => {
  const f = await fixture();
  try {
    for (const payload of [
      { schema: 99, decisions: [f.decision] },
      { schema: 1, decisions: [] },
      { schema: 1, decisions: [f.decision, f.decision] },
      { schema: 1, decisions: [{ ...f.decision, gameId: "unknown-game" }] },
    ]) {
      await writeFile(f.input, JSON.stringify(payload));
      const result = run(f.dir, f.input);
      assert.notEqual(result.status, 0, JSON.stringify(payload));
      const state = JSON.parse(await readFile(join(f.dir, "catalog.json"), "utf8"));
      assert.deepEqual(state.games, f.state.games); assert.deepEqual(state.jobs, f.state.jobs);
    }
  } finally { await rm(f.dir, { recursive: true, force: true }); }
});
