// Read-only catalog/media audit; one small image in memory, no source requests.
import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { readiness } from "./policy.mjs";
sharp.cache(false);
sharp.concurrency(1);
const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const state = JSON.parse(await readFile(resolve(dir, "catalog.json"), "utf8"));
const invalid = [],
  missing = [],
  hashes = new Map(),
  sources = {},
  jobs = {};
let bytes = 0,
  landscape = 0,
  covers = 0;
for (const job of state.jobs) jobs[job.status] = (jobs[job.status] || 0) + 1;
for (const game of state.games) {
  if (game.readiness === "ready" && readiness(game) !== "ready")
    invalid.push({ id: game.id, reason: "minimum-fields" });
  if (game.readiness !== "ready")
    missing.push({
      id: game.id,
      title: game.title,
      fields: [
        !game.image_url && "image",
        !game.description?.trim() && "description",
        !game.platforms?.length && "platforms",
      ].filter(Boolean),
    });
  if (!game.image_url) continue;
  if (!/^[a-f\d-]{36}$/i.test(game.id))
    throw new Error("Invalid image identity");
  try {
    const path = resolve(dir, "covers", `${game.id}.webp`),
      info = await stat(path);
    if (info.size > 2_000_000) throw new Error("Image exceeds local budget");
    const buffer = await readFile(path),
      metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height || metadata.format !== "webp")
      throw new Error("Invalid WebP");
    // Reading metadata alone does not catch a damaged image bitstream.
    await sharp(buffer, { limitInputPixels: 2_000_000 })
      .resize(1, 1, { fit: "inside" })
      .raw()
      .toBuffer();
    const hash = createHash("sha256").update(buffer).digest("hex");
    hashes.set(hash, [
      ...(hashes.get(hash) || []),
      { id: game.id, title: game.title },
    ]);
    covers++;
    bytes += info.size;
    if (metadata.width > metadata.height * 1.1) landscape++;
    const source = game.provenance.cover?.kind || "previous-pilot";
    sources[source] = (sources[source] || 0) + 1;
  } catch (error) {
    invalid.push({ id: game.id, reason: error.message });
  }
}
const audit = {
  at: new Date().toISOString(),
  total: state.games.length,
  ready: state.games.filter((g) => g.readiness === "ready").length,
  uniqueIds: new Set(state.games.map((g) => g.id)).size,
  uniqueQids: new Set(state.games.map((g) => g.qid)).size,
  covers,
  coverBytes: bytes,
  landscape,
  trailers: state.games.filter((g) => g.trailer_url).length,
  knownYears: state.games.filter((g) => g.release_year).length,
  synopsisSources: state.games.reduce((all, g) => {
    const method = g.provenance.synopsis?.method || "previous-pilot-or-missing";
    all[method] = (all[method] || 0) + 1;
    return all;
  }, {}),
  sources,
  jobs,
  invalid,
  missing,
  identicalImages: [...hashes.values()].filter((games) => games.length > 1),
};
await writeFile(resolve(dir, "audit.json"), JSON.stringify(audit, null, 2));
console.log(
  JSON.stringify(
    {
      ...audit,
      missing: missing.length,
      identicalImages: audit.identicalImages.length,
    },
    null,
    2,
  ),
);
if (
  invalid.length ||
  audit.uniqueIds !== audit.total ||
  audit.uniqueQids !== audit.total
)
  process.exitCode = 1;
