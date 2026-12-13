#!/usr/bin/env node
import { parseArgs } from "node:util";
import { mediaConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { runBackfill } from "./catalog-variants-lib.mjs";

const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    limit: { type: "string" },
    concurrency: { type: "string", default: "4" },
    sample: { type: "string", default: "10" },
  },
});

let env = process.env;
if (args.local) {
  const { ensureLocalBucket, localMediaEnv } = await import("../../infra/media/local-storage.mjs");
  env = { ...localMediaEnv("clubedojogo-public") };
  await ensureLocalBucket(env.MEDIA_PUBLIC_BUCKET);
}
const config = mediaConfig(env);
if (!config) throw new Error("Configure MEDIA_* (ou use --local para o Supabase local).");
const client = createMediaS3Client(config, { timeoutMs: 60_000 });

const report = await runBackfill(client, {
  execute: args.execute,
  limit: args.limit ? Math.max(1, Number(args.limit) || 1) : undefined,
  concurrency: Math.max(1, Math.min(16, Number(args.concurrency) || 4)),
  sample: Math.max(0, Number(args.sample) || 10),
});
console.log(JSON.stringify({ bucket: config.bucket, ...report }, null, 2));
if (!args.execute) console.log("Simulação: nada foi gravado. Rode de novo com --execute para criar as variantes.");
process.exitCode = report.failed ? 1 : 0;
