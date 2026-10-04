import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

test("seed is local, preserves 100 UUIDs, is non-destructive and refresh skips non-due work", async () => {
  const dir = await mkdtemp(join(tmpdir(), "clube-catalog-fixture-"));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      ["--max-old-space-size=128", "scripts/catalog-mvp/build.mjs", ...args],
      {
        env: { ...process.env, CATALOG_LOCAL_DIR: dir },
        encoding: "utf8",
        timeout: 10000,
      },
    );
  try {
    const first = run("seed");
    assert.equal(first.status, 0, first.stderr);
    const before = await readFile(join(dir, "catalog.json"), "utf8");
    const s = JSON.parse(before);
    assert.equal(s.games.length, 100);
    assert.equal(new Set(s.games.map((g) => g.id)).size, 100);
    assert.equal(s.stats.externalLlmCalls, 0);
    assert.equal(s.stats.requests, 0);
    assert.equal(run("seed").status, 1);
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), before);
    assert.equal(run("collect", "--id", "not-in-allowlist").status, 1);
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), before);
    const refresh = run("refresh", "--limit", "1");
    assert.equal(refresh.status, 0, refresh.stderr);
    const after = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    assert.deepEqual(after.games, s.games);
    assert.equal(after.stats.requests, 0);
    after.games[0].provenance.metadataCheckedAt = "2026-09-22T12:00:00Z";
    after.games[0].releases = [{ date: "+2026-00-00T00:00:00Z", precision: 9 }];
    await writeFile(join(dir, "catalog.json"), JSON.stringify(after));
    const scheduled = run("schedule");
    assert.equal(scheduled.status, 0, scheduled.stderr);
    const rescheduled = JSON.parse(
      await readFile(join(dir, "catalog.json"), "utf8"),
    );
    assert.equal(rescheduled.stats.requests, 0);
    assert.equal(
      rescheduled.jobs[0].nextMetadataAt,
      "2026-09-29T12:00:00.000Z",
    );
    assert.deepEqual(
      rescheduled.games,
      after.games,
      "rescheduling never rewrites content",
    );
    const extra = {
      id: "aaaaaaaa-aaaa-5aaa-8aaa-aaaaaaaaaaaa",
      qid: "Q999999998",
      title: s.games[0].title,
      priority: 1,
    };
    const index = {
      schema: 1,
      games: [
        ...s.games.map((g) => ({
          id: g.id,
          qid: g.qid,
          title: g.title,
          priority: 10,
        })),
        extra,
      ],
    };
    await writeFile(join(dir, "priority-index.json"), JSON.stringify(index));
    assert.equal(run("expand", "--limit", "101").status, 0);
    assert.equal(run("expand", "--limit", "101").status, 0);
    assert.equal(
      run("expand", "--limit", "2000").status,
      0,
      "expand may select beyond the first thousand when the index grows",
    );
    assert.equal(
      run("collect", "--limit", "1001").status,
      1,
      "network work remains bounded per invocation",
    );
    const expanded = JSON.parse(
      await readFile(join(dir, "catalog.json"), "utf8"),
    );
    assert.equal(
      expanded.games.length,
      101,
      "same-name editions stay separate; expansion idempotent",
    );
    assert.equal(expanded.stats.requests, 0);
    assert.equal(expanded.games[0].description, s.games[0].description);
    const redirect = {
      from: s.games[0].qid,
      to: extra.qid,
      retainedId: s.games[0].id,
      duplicateId: extra.id,
    };
    index.identityReview = { redirects: [redirect] };
    await writeFile(join(dir, "priority-index.json"), JSON.stringify(index));
    assert.equal(run("reconcile").status, 1, "no merge without identity proof");
    await mkdir(join(dir, "cache/entities"), { recursive: true });
    await writeFile(
      join(dir, "cache/entities", `${redirect.from}.json`),
      JSON.stringify({ id: redirect.to }),
    );
    assert.equal(run("reconcile").status, 0);
    assert.equal(run("reconcile").status, 0);
    const reconciled = JSON.parse(
      await readFile(join(dir, "catalog.json"), "utf8"),
    );
    assert.equal(reconciled.games.length, 100);
    assert.equal(reconciled.games[0].id, s.games[0].id);
    assert.equal(reconciled.games[0].qid, extra.qid);
    assert.equal(
      reconciled.mergedGames.length,
      1,
      "duplicate preserved in audit archive",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("refinement uses cached identity without changing collection jobs or metadata", async () => {
  const dir = await mkdtemp(join(tmpdir(), "clube-media-fixture-"));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      ["--max-old-space-size=128", "scripts/catalog-mvp/build.mjs", ...args],
      {
        env: { ...process.env, CATALOG_LOCAL_DIR: dir },
        encoding: "utf8",
        timeout: 10000,
      },
    );
  try {
    assert.equal(run("seed").status, 0);
    const before = JSON.parse(
      await readFile(join(dir, "catalog.json"), "utf8"),
    );
    const game = before.games[0];
    // No release evidence means archive discovery must not guess an edition.
    game.release_year = null;
    game.releases = [];
    await writeFile(join(dir, "catalog.json"), JSON.stringify(before));
    await mkdir(join(dir, "cache/entities"), { recursive: true });
    await writeFile(
      join(dir, "cache/entities", `${game.qid}.json`),
      JSON.stringify({ id: game.qid, claims: {} }),
    );
    const result = run("refine", "--id", game.id, "--limit", "1");
    assert.equal(result.status, 0, result.stderr);
    const after = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    assert.deepEqual(after.jobs, before.jobs);
    assert.equal(after.requests, 0);
    for (const field of [
      "id",
      "title",
      "description",
      "platforms",
      "releases",
      "revision",
      "image_url",
      "trailer_url",
    ])
      assert.deepEqual(after.games[0][field], game[field], field);
    assert.equal(after.games[0].provenance.mediaRefinement.version, 3);
    after.games[0].trailer_url = "https://www.youtube.com/watch?v=abcdefghijk";
    after.games[0].provenance.trailer = { title: "Cosmetic trailer" };
    await writeFile(join(dir, "catalog.json"), JSON.stringify(after));
    const rejected = run(
      "refine",
      "--id",
      game.id,
      "--limit",
      "1",
      "--reject-trailer",
      "Cosmetic-only video",
    );
    assert.equal(rejected.status, 0, rejected.stderr);
    const checked = JSON.parse(
      await readFile(join(dir, "catalog.json"), "utf8"),
    );
    assert.equal(checked.games[0].trailer_url, null);
    assert.equal(
      checked.games[0].provenance.rejectedTrailers.at(-1).reason,
      "Cosmetic-only video",
    );
    assert.ok(checked.games[0].revision > after.games[0].revision);
    assert.deepEqual(checked.jobs, before.jobs);
    assert.equal(checked.games[0].description, game.description);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
