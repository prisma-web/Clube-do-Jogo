#!/usr/bin/env node
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { mediaConfig } from "../../apps/web/src/lib/media-config.ts";
import { AVATAR_IMAGE } from "../../packages/domain/src/media-image.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { putVariants } from "../../apps/web/src/lib/media-variants.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: args } = parseArgs({
  options: {
    execute: { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    concurrency: { type: "string", default: "4" },
    out: { type: "string" },
    input: { type: "string" },
    "allow-insecure-sources": { type: "boolean", default: false },
  },
});
const insecure = args["allow-insecure-sources"];
const MAX_SOURCE_BYTES = 5_000_000;
const TIMEOUT_MS = 10_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let env = process.env;
let supabase = { url: env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY };
if (args.local) {
  process.chdir(root);
  const { ensureLocalBucket, localMediaEnv } = await import("../../infra/media/local-storage.mjs");
  const { localEnvironment } = await import("../../infra/local-supabase/environment.mjs");
  const local = localEnvironment();
  env = localMediaEnv("clubedojogo-public", { publicBase: process.env.LOCAL_MEDIA_PUBLIC_BASE });
  supabase = { url: local.NEXT_PUBLIC_SUPABASE_URL, key: local.SUPABASE_SERVICE_ROLE_KEY };
  await ensureLocalBucket(env.MEDIA_PUBLIC_BUCKET);
}
const config = mediaConfig(env);
if (!config) throw new Error("Configure MEDIA_* (ou use --local para o Supabase local).");
const client = createMediaS3Client(config);
const ownPrefix = `${config.publicUrl}/avatars/`;

async function readProfiles() {
  if (args.input) return JSON.parse(await readFile(resolve(args.input), "utf8"));
  if (!supabase.url || !supabase.key) throw new Error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou use --local).");
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const response = await fetch(
      `${supabase.url}/rest/v1/profiles?select=id,avatar_url&avatar_url=not.is.null&order=id`,
      { headers: { apikey: supabase.key, authorization: `Bearer ${supabase.key}`, range: `${from}-${from + 999}` }, signal: AbortSignal.timeout(30_000) },
    );
    if (!response.ok) throw new Error(`profiles: HTTP ${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function privateAddress(address) {
  if (isIP(address) === 6) {
    const a = address.toLowerCase();
    if (a.startsWith("::ffff:")) return privateAddress(a.slice(7));
    return a === "::1" || a === "::" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe80");
  }
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function download(link) {
  let url = new URL(link);
  for (let hop = 0; hop <= 3; hop++) {
    if (url.username || url.password) throw new Error("credentials");
    if (url.protocol !== "https:" && !(insecure && url.protocol === "http:")) throw new Error("not_https");
    if (!insecure) {
      const addresses = await lookup(url.hostname, { all: true });
      if (!addresses.length || addresses.some(({ address }) => privateAddress(address))) throw new Error("private_address");
    }
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "image/*" } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      url = new URL(response.headers.get("location") || "", url);
      continue;
    }
    if (!response.ok) throw new Error(`http_${response.status}`);
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/") || type === "image/svg+xml") throw new Error(`type_${type || "unknown"}`);
    if (Number(response.headers.get("content-length") || 0) > MAX_SOURCE_BYTES) throw new Error("too_large");
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body) {
      total += chunk.length;
      if (total > MAX_SOURCE_BYTES) throw new Error("too_large");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error("redirects");
}

async function compress(source) {
  const meta = await sharp(source, { limitInputPixels: 40_000_000 }).metadata();
  if (!["jpeg", "png", "webp", "gif", "avif", "heif", "tiff"].includes(meta.format || "")) throw new Error(`format_${meta.format}`);
  for (const [side, quality] of AVATAR_IMAGE.encodings) {
    const output = await sharp(source, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .webp({ quality: Math.round(quality * 100) })
      .toBuffer();
    if (output.length <= AVATAR_IMAGE.maxBytes) return output;
  }
  throw new Error("still_too_large");
}

const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`;
const profiles = await readProfiles();
const report = { profiles: profiles.length, alreadyCopied: 0, copied: 0, wouldCopy: 0, failed: 0, sourceBytes: 0, storedBytes: 0, reasons: {} };
const updates = [];
const failures = [];

async function migrate(profile) {
  const link = typeof profile.avatar_url === "string" ? profile.avatar_url.trim() : "";
  if (!uuid.test(profile.id || "") || !link) return;
  if (link.startsWith(ownPrefix)) {
    report.alreadyCopied++;
    return;
  }
  try {
    const source = await download(link);
    const stored = await compress(source);
    const hash = createHash("sha256").update(stored).digest("hex");
    const key = `avatars/${profile.id.toLowerCase()}/${hash}.webp`;
    report.sourceBytes += source.length;
    report.storedBytes += stored.length;
    if (args.execute) {
      if (!(await client.head(key))) {
        await putVariants(client, key, stored);
        await client.put(key, stored, { contentType: "image/webp", sha256: hash });
      }
      report.copied++;
    } else report.wouldCopy++;
    updates.push(`UPDATE public.profiles SET avatar_url = ${sqlText(`${config.publicUrl}/${key}`)} WHERE id = ${sqlText(profile.id)} AND avatar_url = ${sqlText(profile.avatar_url)};`);
  } catch (error) {
    const reason = error instanceof Error ? (error.name === "TimeoutError" ? "timeout" : error.message.split(":")[0].slice(0, 40)) : "error";
    report.failed++;
    report.reasons[reason] = (report.reasons[reason] || 0) + 1;
    failures.push({ id: profile.id, reason });
  }
}

let next = 0;
const workers = Math.max(1, Math.min(16, Number(args.concurrency) || 4));
await Promise.all(Array.from({ length: workers }, async () => {
  while (next < profiles.length) await migrate(profiles[next++]);
}));

console.error(JSON.stringify({ mode: args.execute ? "execute" : "dry-run", bucket: config.bucket, ...report, failures: failures.slice(0, 50) }, null, 2));
if (!updates.length) {
  console.error("Nada a atualizar.");
} else if (!args.execute) {
  console.error(`Simulação: ${report.wouldCopy} fotos seriam copiadas (${(report.storedBytes / 1024).toFixed(0)} KB). Nada foi enviado; rode com --execute no dia do deploy.`);
} else {
  const sql = ["-- Avatares copiados para o bucket de mídia (scripts/media/migrate-avatars.mjs).", "BEGIN;", ...updates.sort(), "COMMIT;", ""].join("\n");
  const out = resolve(args.out || resolve(root, `.local/avatar-migration/updates-${new Date().toISOString().replace(/[:.]/g, "-")}.sql`));
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, sql);
  process.stdout.write(sql);
  console.error(`${report.copied} fotos no bucket. SQL salvo em ${out}: aplique-o no banco (passo do runbook).`);
}
process.exitCode = 0;
