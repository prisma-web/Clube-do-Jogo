// The local Supabase Storage as the media bucket's stand-in (S3 endpoint at /storage/v1/s3), so
// the R2 code path runs without Cloudflare. storage-api must be running: Harbor's launcher
// excludes it, see docs/media-r2.md ("Testar localmente"). Local stack only; never production.
import { localEnvironment } from "../local-supabase/environment.mjs";

export const LOCAL_API = "http://127.0.0.1:54381";
// The Supabase CLI's fixed local S3 protocol keys (supabase/cli, same on every machine).
const LOCAL_S3_KEY_ID = "625729a08b95bf1b7ff351a663f3a23c";
const LOCAL_S3_SECRET = "850181e4652dd023b7a98c58ae0d2d34bd487ee0cc3254aed6eda37307425907";

/** MEDIA_* for the local stack; `publicBase` replaces 127.0.0.1:54381 in public URLs (e.g. the tailnet). */
export function localMediaEnv(bucket, { publicBase = LOCAL_API } = {}) {
  return {
    MEDIA_S3_ENDPOINT: `${LOCAL_API}/storage/v1/s3`,
    MEDIA_S3_REGION: "local",
    MEDIA_S3_ACCESS_KEY_ID: process.env.LOCAL_S3_ACCESS_KEY_ID || LOCAL_S3_KEY_ID,
    MEDIA_S3_SECRET_ACCESS_KEY: process.env.LOCAL_S3_SECRET_ACCESS_KEY || LOCAL_S3_SECRET,
    MEDIA_PUBLIC_BUCKET: bucket,
    MEDIA_PUBLIC_URL: `${publicBase}/storage/v1/object/public/${bucket}`,
  };
}

async function storage(path, init = {}) {
  const { SUPABASE_SERVICE_ROLE_KEY: key } = localEnvironment();
  return fetch(`${LOCAL_API}/storage/v1/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key}`, apikey: key, "content-type": "application/json", ...init.headers },
  });
}

/** Creates the public bucket when missing (idempotent). */
export async function ensureLocalBucket(bucket) {
  const status = await fetch(`${LOCAL_API}/storage/v1/status`).catch(() => null);
  if (!status?.ok) throw new Error("storage-api local não está rodando (veja docs/media-r2.md, \"Testar localmente\").");
  const response = await storage("bucket", { method: "POST", body: JSON.stringify({ id: bucket, name: bucket, public: true }) });
  if (!response.ok && !/already exists|Duplicate/i.test(await response.text())) throw new Error(`bucket ${bucket}: HTTP ${response.status}`);
}

/** Empties and deletes a test bucket. */
export async function dropLocalBucket(bucket) {
  await storage(`bucket/${bucket}/empty`, { method: "POST" });
  await storage(`bucket/${bucket}`, { method: "DELETE" });
}
