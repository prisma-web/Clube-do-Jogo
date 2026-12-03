import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { compactCache } from "./compact-cache.mjs";

test("compaction preserves exact bytes, newer gzip and unrelated data; reruns are idempotent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-cache-compact-")), media = join(dir, "cache/media");
  try {
    await mkdir(media, { recursive: true });
    const data = Buffer.from(JSON.stringify({ at: 123, url: "https://www.nintendo.com/", body: "A".repeat(10000) }, null, 2));
    const names = ["a", "b", "c", "d", "e"].map((c) => c.repeat(64) + ".json");
    for (const name of names.slice(0, 3)) await writeFile(join(media, name), data);
    await writeFile(join(media, names[1] + ".gz"), gzipSync(data));
    const newer = Buffer.from(JSON.stringify({ at: 456, url: "https://www.nintendo.com/", body: "newer" }));
    await writeFile(join(media, names[2] + ".gz"), gzipSync(newer));
    await writeFile(join(dir, "catalog.json"), "important catalog");
    await writeFile(join(media, "other.json"), "unrelated");
    await writeFile(join(media, names[3]), "not JSON");
    await symlink(join(dir, "catalog.json"), join(media, names[4]));
    const before = await readdir(media), dry = await compactCache(dir);
    assert.equal(dry.dryRun, true); assert.equal(dry.eligible, 2);
    assert.deepEqual(await readdir(media), before);
    const actual = await compactCache(dir, { execute: true });
    assert.equal(actual.compacted, 1); assert.equal(actual.removedIdenticalLegacy, 1);
    assert.equal(actual.skipped.length, 2); assert.equal(actual.errors.length, 1);
    for (const name of names.slice(0, 2)) {
      await assert.rejects(readFile(join(media, name)), { code: "ENOENT" });
      assert.ok(gunzipSync(await readFile(join(media, name + ".gz"))).equals(data));
    }
    assert.ok((await readFile(join(media, names[2]))).equals(data));
    assert.ok(gunzipSync(await readFile(join(media, names[2] + ".gz"))).equals(newer));
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), "important catalog");
    assert.equal(await readFile(join(media, "other.json"), "utf8"), "unrelated");
    const again = await compactCache(dir, { execute: true });
    assert.equal(again.compacted, 0); assert.equal(again.removedIdenticalLegacy, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("symlinked catalog/cache directories are refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-cache-symlink-"));
  try {
    await mkdir(join(dir, "real", "media"), { recursive: true });
    await symlink(join(dir, "real"), join(dir, "cache"));
    await assert.rejects(compactCache(dir, { execute: true }), /symlink_or_non_directory/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
