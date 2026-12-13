#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { moveNoteImages } from "./note-images.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    batch: { type: "string", default: "25" },
  },
});

let env = process.env;
let databaseUrl = env.NOTE_IMAGES_DB_URL || env.SUPABASE_DB_URL;
if (args.local) {
  process.chdir(root);
  const { ensureLocalBucket, localMediaEnv } = await import("../../infra/media/local-storage.mjs");
  env = { ...localMediaEnv("clubedojogo-public"), MEDIA_PRIVATE_BUCKET: "clubedojogo-private" };
  databaseUrl = "postgresql://postgres:postgres@127.0.0.1:54382/postgres";
  await ensureLocalBucket(env.MEDIA_PRIVATE_BUCKET, { public: false });
}
const config = mediaPrivateConfig(env);
if (!config) throw new Error("Configure MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves (ou use --local).");
if (!databaseUrl) throw new Error("Defina NOTE_IMAGES_DB_URL ou SUPABASE_DB_URL (ou use --local).");

const db = new pg.Client({ connectionString: databaseUrl });
await db.connect();
try {
  const report = await moveNoteImages(db, createMediaS3Client(config), {
    execute: args.execute,
    batch: Math.max(1, Math.min(200, Number(args.batch) || 25)),
  });
  console.log(JSON.stringify({ bucket: config.bucket, ...report }, null, 2));
  if (!args.execute) console.error("Simulação: nada foi enviado nem alterado. Rode com --execute para mover as imagens.");
} finally {
  await db.end();
}
