// Local media pass: measures every stored cover, edition cover and screenshot, and scales
// down the ones above the limits. It never downloads and never changes an identity.
//
//   covers / edition covers   inside 600×900, WebP quality 80
//   screenshots               at most 1280 wide (content-addressed: measured, never rewritten)
//
// A file already inside its limit keeps its bytes. Re-encoding a lossy WebP at the same size
// only adds a second generation of artifacts for a few percent, so it is not done. A file
// above the limit is scaled down once (the resampling hides the extra generation).
//
// The measurements go to `provenance.coverFile` and `provenance.galleryFiles`, outside the
// objects the review fingerprint covers: measuring a file is not a content change.
// Dry run by default; --execute takes worker.lock and writes catalog.json once.
import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { COVER_ENCODING, orientation } from "./media.mjs";
import { withWorkerLock } from "./enrich-lib.mjs";

export const GALLERY_LIMIT = { maxWidth: 1280, maxHeight: 960 };
/** Quality the collector used before the single encoder existed (covers 82, screenshots 74). */
const LEGACY_QUALITY = { cover: 82, gallery: 74 };

const atomic = async (path, bytes) => {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, path);
};

/**
 * Measure one stored WebP and, when it exceeds the limit, scale it down.
 * Returns the record kept in provenance plus the byte counts of this run.
 */
export async function optimizeCover(path, { execute, known }) {
  const before = (await stat(path)).size;
  const meta = await sharp(path, { limitInputPixels: 24_000_000 }).metadata();
  if (!meta.width || !meta.height || meta.format !== "webp") throw new Error(`invalid_webp:${path}`);
  const oversize = meta.width > COVER_ENCODING.maxWidth || meta.height > COVER_ENCODING.maxHeight;
  if (!oversize) return { before, after: before, record: { width: meta.width, height: meta.height, bytes: before,
    orientation: orientation(meta), compression: { ...COVER_ENCODING, quality: known?.quality ?? LEGACY_QUALITY.cover, status: known?.status || "kept" } } };
  const encoded = await sharp(path, { limitInputPixels: 24_000_000 })
    .resize({ width: COVER_ENCODING.maxWidth, height: COVER_ENCODING.maxHeight, fit: "inside", withoutEnlargement: true })
    .webp({ quality: COVER_ENCODING.quality }).toBuffer();
  const output = await sharp(encoded).metadata();
  if (execute) await atomic(path, encoded);
  return { before, after: encoded.length, resized: true, record: { width: output.width, height: output.height, bytes: encoded.length,
    orientation: orientation(output), compression: { ...COVER_ENCODING, status: "resized", from: `${meta.width}x${meta.height}` } } };
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false },
  } });
  const dir = resolve(values.dir), catalogPath = join(dir, "catalog.json");
  sharp.concurrency(1);
  sharp.cache(false);
  const run = async () => {
    const state = JSON.parse(await readFile(catalogPath, "utf8"));
    const at = new Date().toISOString();
    const total = { covers: { files: 0, before: 0, after: 0, resized: 0, kept: 0 }, editions: { files: 0, before: 0, after: 0, resized: 0, kept: 0 },
      gallery: { files: 0, bytes: 0, oversize: 0 }, failures: [] };
    const tally = (bucket, result) => { bucket.files++; bucket.before += result.before; bucket.after += result.after; bucket[result.resized ? "resized" : "kept"]++; };
    for (const game of state.games) {
      game.provenance ||= {};
      if (game.image_url) try {
        const known = game.provenance.cover?.compression || game.provenance.coverFile?.compression;
        const result = await optimizeCover(join(dir, "covers", `${game.id}.webp`), { execute: values.execute, known });
        tally(total.covers, result);
        game.provenance.coverFile = { ...result.record, compression: { ...result.record.compression, at: game.provenance.coverFile?.compression?.at || at } };
      } catch (error) { total.failures.push({ game: game.id, kind: "cover", error: error.message }); }
      for (const edition of game.provenance.editions || []) try {
        const result = await optimizeCover(join(dir, "editions", game.id, `${edition.sha256}.webp`), { execute: false, known: edition.compression });
        tally(total.editions, result);
      } catch (error) { total.failures.push({ game: game.id, kind: "edition", error: error.message }); }
      const files = {};
      for (const name of await readdir(join(dir, "screenshots", game.id)).catch(() => [])) {
        const hash = /^([a-f0-9]{64})\.webp$/.exec(name)?.[1];
        if (!hash || !(game.screenshot_urls || []).some((url) => url.endsWith(`/${hash}`))) continue;
        try {
          const path = join(dir, "screenshots", game.id, name);
          const meta = await sharp(path).metadata(), bytes = (await stat(path)).size;
          const oversize = meta.width > GALLERY_LIMIT.maxWidth;
          total.gallery.files++; total.gallery.bytes += bytes; if (oversize) total.gallery.oversize++;
          // The file name is the hash of its bytes: an oversize screenshot is reported, not rewritten.
          files[hash] = { width: meta.width, height: meta.height, bytes,
            compression: { format: "webp", quality: LEGACY_QUALITY.gallery, ...GALLERY_LIMIT, status: oversize ? "oversize" : "kept" } };
        } catch (error) { total.failures.push({ game: game.id, kind: "screenshot", error: error.message }); }
      }
      if (Object.keys(files).length) game.provenance.galleryFiles = files; else delete game.provenance.galleryFiles;
    }
    const report = { schema: 2, at, execute: values.execute, ...total,
      coverBytesSaved: total.covers.before - total.covers.after };
    if (values.execute) {
      state.stats = { ...state.stats, updatedAt: at, mediaCompression: { at, cover: COVER_ENCODING, gallery: GALLERY_LIMIT,
        coverBytesBefore: total.covers.before, coverBytesAfter: total.covers.after, galleryBytes: total.gallery.bytes } };
      await atomic(catalogPath, Buffer.from(JSON.stringify(state)));
      await atomic(join(dir, "media-compression-report.json"), Buffer.from(JSON.stringify(report, null, 1)));
    }
    return report;
  };
  const report = values.execute ? await withWorkerLock(dir, run) : await run();
  console.log(JSON.stringify({ ...report, failures: report.failures.slice(0, 20), failureCount: report.failures.length }, null, 1));
  if (report.failures.length) process.exitCode = 1;
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
