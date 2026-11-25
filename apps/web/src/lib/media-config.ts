/**
 * Where public images live: an S3-compatible bucket (Cloudflare R2 in production, local Supabase
 * Storage's S3 endpoint in development) and the public origin that serves it.
 *
 *   MEDIA_S3_ENDPOINT           https://<account>.r2.cloudflarestorage.com
 *   MEDIA_S3_REGION             auto (R2); local Supabase Storage uses "local"
 *   MEDIA_S3_ACCESS_KEY_ID      server only
 *   MEDIA_S3_SECRET_ACCESS_KEY  server only
 *   MEDIA_PUBLIC_BUCKET         catalog covers/screenshots, avatars, club pictures
 *   MEDIA_PUBLIC_URL            public origin of that bucket, e.g. https://clubedojogo-img.<domain>
 *   CATALOG_MEDIA_PUBLIC_URL    optional; defaults to MEDIA_PUBLIC_URL + "/catalog"
 *
 * Object keys (content-addressed, never overwritten):
 *   catalog/covers/<sha256>.webp, catalog/screenshots/<sha256>.webp   (scripts/catalog-mvp/publish-media.mjs)
 *   avatars/<user-id>/<sha256>.<ext>, clubs/<club-id>/<sha256>.<ext>  (/api/media/*)
 *
 * Pure (no I/O, no secrets logged): next.config.ts, server code and Node scripts all import it.
 */
type Env = Record<string, string | undefined>;

export interface MediaS3Config {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}
export interface MediaConfig extends MediaS3Config {
  /** Public origin (and optional path) of the bucket, without a trailing slash. */
  publicUrl: string;
}

export const CATALOG_MEDIA_PREFIX = "catalog";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** An http(s) URL without credentials, query or hash; plain http only on loopback. Trailing slash removed. */
export function mediaUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback.has(url.hostname))) return null;
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** The bucket and its public URL, or null when any MEDIA_* setting is missing or invalid. */
export function mediaConfig(env: Env = process.env): MediaConfig | null {
  const endpoint = mediaUrl(env.MEDIA_S3_ENDPOINT);
  const publicUrl = mediaUrl(env.MEDIA_PUBLIC_URL);
  const bucket = env.MEDIA_PUBLIC_BUCKET?.trim();
  const accessKeyId = env.MEDIA_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.MEDIA_S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !publicUrl || !bucket || !accessKeyId || !secretAccessKey) return null;
  // S3 bucket naming rules (R2 is stricter than this; the provider has the last word).
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  return { endpoint, region: env.MEDIA_S3_REGION?.trim() || "auto", accessKeyId, secretAccessKey, bucket, publicUrl };
}

/** Public base of catalog media: CATALOG_MEDIA_PUBLIC_URL, else MEDIA_PUBLIC_URL + "/catalog". */
export function catalogMediaPublicUrl(env: Env = process.env): string | null {
  if (env.CATALOG_MEDIA_PUBLIC_URL) return mediaUrl(env.CATALOG_MEDIA_PUBLIC_URL);
  const base = mediaUrl(env.MEDIA_PUBLIC_URL);
  return base ? `${base}/${CATALOG_MEDIA_PREFIX}` : null;
}

/** Origins the browser loads public media from (for the CSP and next/image). */
export function mediaOrigins(env: Env = process.env): string[] {
  const origins = [mediaUrl(env.MEDIA_PUBLIC_URL), catalogMediaPublicUrl(env)]
    .filter((value): value is string => Boolean(value))
    .map((value) => new URL(value).origin);
  return [...new Set(origins)];
}
