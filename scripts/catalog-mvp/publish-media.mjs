#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CATALOG_MEDIA_PREFIX, catalogMediaPublicUrl, mediaConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { putVariants, variantKey, variantWidths } from "../media/catalog-variants-lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    dir: { type: "string", default: resolve(root, ".local/catalog-mvp") },
    concurrency: { type: "string", default: "8" },
    limit: { type: "string" },
    local: { type: "boolean", default: false },
  },
});
const concurrency = Math.max(1, Math.min(32, Number(args.concurrency) || 8));
const MAX_FILE_BYTES = 2_000_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha = /^[0-9a-f]{64}$/i;

let env = process.env;
if (args.local) {
  const { ensureLocalBucket, localMediaEnv } = await import("../../infra/media/local-storage.mjs");
  env = { ...localMediaEnv("clubedojogo-public") };
  await ensureLocalBucket(env.MEDIA_PUBLIC_BUCKET);
}
const config = mediaConfig(env);
if (!config) throw new Error("Configure MEDIA_* (ou use --local para o Supabase local).");
const catalogBase = catalogMediaPublicUrl(env);
if (catalogBase !== `${config.publicUrl}/${CATALOG_MEDIA_PREFIX}`)
  throw new Error(`CATALOG_MEDIA_PUBLIC_URL deve ser ${config.publicUrl}/${CATALOG_MEDIA_PREFIX} (ou ficar vazio) para usar este bucket.`);
const client = createMediaS3Client(config, { timeoutMs: 60_000 });

function mediaFiles(game) {
  if (!uuid.test(game.id || "")) return [];
  const files = [];
  if (typeof game.image_url === "string" && game.image_url.startsWith(`/api/local-catalog/${game.id}/cover`))
    files.push({ kind: "cover", file: resolve(args.dir, "covers", `${game.id}.webp`) });
  const editionPrefix = `/api/local-catalog/${game.id}/cover?edition=`;
  for (const edition of Array.isArray(game.editions) ? game.editions : []) {
    const hash = typeof edition?.cover === "string" && edition.cover.startsWith(editionPrefix) ? edition.cover.slice(editionPrefix.length) : "";
    if (sha.test(hash)) files.push({ kind: "edition", ref: hash, file: resolve(args.dir, "editions", game.id, `${hash}.webp`) });
  }
  const shotPrefix = `/api/local-catalog/${game.id}/screenshots/`;
  for (const url of new Set(Array.isArray(game.screenshot_urls) ? game.screenshot_urls : [])) {
    const hash = typeof url === "string" && url.startsWith(shotPrefix) ? url.slice(shotPrefix.length) : "";
    if (sha.test(hash)) files.push({ kind: "screenshot", ref: hash, file: resolve(args.dir, "screenshots", game.id, `${hash}.webp`) });
  }
  return files;
}

const catalog = JSON.parse(await readFile(resolve(args.dir, "catalog.json"), "utf8"));
const games = (catalog.games || []).slice(0, args.limit ? Number(args.limit) : undefined);
const tasks = games.flatMap((game) => mediaFiles(game).map((entry) => ({ ...entry, game: game.id })));

const report = { files: tasks.length, bytes: 0, present: 0, presentBytes: 0, uploaded: 0, uploadedBytes: 0, missingLocal: 0, wouldUpload: 0, wouldUploadBytes: 0, failed: 0, sizeMismatch: 0, variantsMissing: 0 };
const byKind = {};
const manifest = {};
const failures = [];

async function publish(task) {
  let body;
  try {
    const info = await stat(task.file);
    if (!info.isFile() || info.size < 1 || info.size > MAX_FILE_BYTES) throw Object.assign(new Error("size"), { code: "SIZE" });
    body = await readFile(task.file);
  } catch {
    report.missingLocal++;
    return;
  }
  const hash = createHash("sha256").update(body).digest("hex");
  const key = `${CATALOG_MEDIA_PREFIX}/${task.kind === "screenshot" ? "screenshots" : "covers"}/${hash}.webp`;
  const entry = (manifest[task.game] ||= {});
  if (task.kind === "cover") entry.cover = key;
  else (entry[task.kind === "edition" ? "editions" : "screenshots"] ||= {})[task.ref] = key;
  report.bytes += body.length;
  const kind = (byKind[task.kind] ||= { files: 0, bytes: 0 });
  kind.files++;
  kind.bytes += body.length;
  try {
    const head = await client.head(key);
    if (head) {
      const missing = [];
      for (const width of variantWidths(key)) if (!(await client.head(variantKey(key, width)))) missing.push(width);
      if (missing.length && args.execute) await putVariants(client, key, body, { missing });
      else if (missing.length) report.variantsMissing++;
      report.present++;
      report.presentBytes += body.length;
      if (head.size !== body.length) report.sizeMismatch++;
      return;
    }
    if (!args.execute) {
      report.wouldUpload++;
      report.wouldUploadBytes += body.length;
      return;
    }
    await client.put(key, body, { contentType: "image/webp", sha256: hash });
    await putVariants(client, key, body);
    report.uploaded++;
    report.uploadedBytes += body.length;
  } catch (error) {
    report.failed++;
    if (failures.length < 20) failures.push(`${task.game} ${task.kind}: ${error instanceof Error ? error.message : error}`);
  }
}

const started = Date.now();
let next = 0;
let done = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < tasks.length) {
      await publish(tasks[next++]);
      if (++done % 500 === 0) console.error(`… ${done}/${tasks.length}`);
    }
  }),
);

const mb = (bytes) => `${(bytes / 1_048_576).toFixed(1)} MB`;
const uniqueKeys = new Set(Object.values(manifest).flatMap((entry) => [entry.cover, ...Object.values(entry.editions || {}), ...Object.values(entry.screenshots || {})].filter(Boolean)));
console.log(JSON.stringify({
  mode: args.execute ? "execute" : "dry-run",
  bucket: config.bucket,
  publicBase: catalogBase,
  games: games.length,
  ...report,
  uniqueObjects: uniqueKeys.size,
  byKind,
  seconds: Math.round((Date.now() - started) / 1000),
  failures,
}, null, 2));
console.log(`${args.execute ? "Enviados" : "A enviar"}: ${args.execute ? report.uploaded : report.wouldUpload} arquivos (${mb(args.execute ? report.uploadedBytes : report.wouldUploadBytes)}); já no bucket: ${report.present} (${mb(report.presentBytes)}); total ${report.files} arquivos, ${mb(report.bytes)}.`);

if (args.execute && !report.failed) {
  const out = resolve(args.dir, "media-publish", "manifest.json");
  let previous = {};
  try {
    const saved = JSON.parse(await readFile(out, "utf8"));
    if (saved.publicBase === catalogBase && saved.bucket === config.bucket) previous = saved.games || {};
  } catch {
  }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(`${out}.tmp`, JSON.stringify({ publicBase: catalogBase, bucket: config.bucket, generatedAt: new Date().toISOString(), games: { ...previous, ...manifest } }));
  await rename(`${out}.tmp`, out);
  console.log(`Manifesto: ${out}`);
}
process.exitCode = report.failed || report.sizeMismatch ? 1 : 0;
