// Lossless local cache compaction. Catalog, media originals and entity files are untouched.
import { readFile, writeFile, readdir, lstat, realpath, link, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";

const MAX_CACHE_BYTES = 16_000_000;
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs;
async function info(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
async function plainDirectory(path) {
  const s = await lstat(path);
  if (!s.isDirectory() || s.isSymbolicLink() || await realpath(path) !== path) throw Error(`symlink_or_non_directory:${path}`);
}
async function matchingGzip(path, bytes) {
  const before = await info(path);
  if (!before) return { exists: false, matches: false };
  if (!before.isFile() || before.isSymbolicLink()) return { exists: true, matches: false, reason: "unsafe_existing_gzip" };
  if (before.size > MAX_CACHE_BYTES) return { exists: true, matches: false, reason: "existing_gzip_too_large" };
  try {
    const decoded = gunzipSync(await readFile(path), { maxOutputLength: MAX_CACHE_BYTES });
    const after = await info(path);
    return { exists: true, matches: decoded.equals(bytes) && after && sameFile(before, after), stat: after,
      reason: decoded.equals(bytes) ? "gzip_changed_during_verification" : "different_or_newer_gzip_preserved" };
  } catch { return { exists: true, matches: false, reason: "unreadable_existing_gzip_preserved" }; }
}

export async function compactCache(directory, { execute = false } = {}) {
  const base = resolve(directory), cache = join(base, "cache"), media = join(cache, "media");
  for (const path of [base, cache, media]) await plainDirectory(path);
  const report = { directory: media, dryRun: !execute, scanned: 0, eligible: 0, compacted: 0, removedIdenticalLegacy: 0,
    originalBytes: 0, compressedBytes: 0, savedBytes: 0, skipped: [], errors: [] };
  const files = (await readdir(media)).filter((name) => /^[a-f0-9]{64}\.json$/.test(name)).sort();
  for (const name of files) {
    report.scanned++;
    const oldPath = join(media, name), target = `${oldPath}.gz`;
    let temp = null;
    try {
      const originalStat = await info(oldPath);
      if (!originalStat?.isFile() || originalStat.isSymbolicLink()) { report.skipped.push({ name, reason: "symlink_or_non_file" }); continue; }
      if (originalStat.size > MAX_CACHE_BYTES) { report.skipped.push({ name, reason: "legacy_cache_too_large" }); continue; }
      const bytes = await readFile(oldPath), payload = JSON.parse(bytes.toString());
      if (!Number.isFinite(payload.at) || typeof payload.url !== "string" || typeof payload.body !== "string") {
        report.skipped.push({ name, reason: "not_a_media_cache_payload" }); continue;
      }
      const afterRead = await info(oldPath);
      if (!afterRead || !sameFile(originalStat, afterRead)) { report.skipped.push({ name, reason: "legacy_changed_during_read" }); continue; }
      let existing = await matchingGzip(target, bytes);
      if (existing.exists && !existing.matches) { report.skipped.push({ name, reason: existing.reason }); continue; }
      const encoded = existing.matches ? null : gzipSync(bytes);
      if (encoded && !gunzipSync(encoded, { maxOutputLength: MAX_CACHE_BYTES }).equals(bytes)) throw Error("gzip_roundtrip_mismatch");
      const encodedSize = encoded?.length ?? existing.stat.size;
      report.eligible++; report.originalBytes += bytes.length; report.compressedBytes += encodedSize;
      if (!execute) { report.savedBytes += existing.matches ? bytes.length : bytes.length - encodedSize; continue; }
      if (!existing.exists) {
        temp = join(media, `.${name}.${randomUUID()}.tmp`);
        await writeFile(temp, encoded, { flag: "wx", mode: 0o600 });
        // Hard-link publishes a complete file exclusively; rename would overwrite
        // a fresh .gz that the concurrent worker may have created meanwhile.
        try { await link(temp, target); }
        catch (error) { if (error.code !== "EEXIST") throw error; }
        await unlink(temp); temp = null;
      }
      existing = await matchingGzip(target, bytes);
      const beforeDelete = await info(oldPath), gzipBeforeDelete = await info(target);
      if (!existing.matches || !beforeDelete || !sameFile(originalStat, beforeDelete) || !gzipBeforeDelete || !sameFile(existing.stat, gzipBeforeDelete)) {
        report.skipped.push({ name, reason: "cache_changed_before_legacy_removal" }); continue;
      }
      // Only the verified regenerable legacy cache file is removed. Exact bytes
      // remain readable from the already-published, roundtrip-checked gzip.
      await unlink(oldPath);
      if (encoded) report.compacted++;
      else report.removedIdenticalLegacy++;
      report.savedBytes += encoded ? bytes.length - gzipBeforeDelete.size : bytes.length;
    } catch (error) { report.errors.push({ name, reason: error.message }); }
    finally { if (temp) await unlink(temp).catch(() => {}); }
  }
  return report;
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false },
  } });
  const report = await compactCache(values.dir, { execute: values.execute });
  console.log(JSON.stringify(report));
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
