type Env = Record<string, string | undefined>;

export interface MediaS3Config {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}
export interface MediaConfig extends MediaS3Config {
  publicUrl: string;
}

export const CATALOG_MEDIA_PREFIX = "catalog";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const bucketName = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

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

export function mediaConfig(env: Env = process.env): MediaConfig | null {
  const endpoint = mediaUrl(env.MEDIA_S3_ENDPOINT);
  const publicUrl = mediaUrl(env.MEDIA_PUBLIC_URL);
  const bucket = env.MEDIA_PUBLIC_BUCKET?.trim();
  const accessKeyId = env.MEDIA_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.MEDIA_S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !publicUrl || !bucket || !accessKeyId || !secretAccessKey) return null;
  if (!bucketName.test(bucket)) return null;
  return { endpoint, region: env.MEDIA_S3_REGION?.trim() || "auto", accessKeyId, secretAccessKey, bucket, publicUrl };
}

export function catalogMediaPublicUrl(env: Env = process.env): string | null {
  if (env.CATALOG_MEDIA_PUBLIC_URL) return mediaUrl(env.CATALOG_MEDIA_PUBLIC_URL);
  const base = mediaUrl(env.MEDIA_PUBLIC_URL);
  return base ? `${base}/${CATALOG_MEDIA_PREFIX}` : null;
}

export function mediaOrigins(env: Env = process.env): string[] {
  const origins = [mediaUrl(env.MEDIA_PUBLIC_URL), catalogMediaPublicUrl(env)]
    .filter((value): value is string => Boolean(value))
    .map((value) => new URL(value).origin);
  return [...new Set(origins)];
}


export function mediaPrivateConfig(env: Env = process.env): MediaS3Config | null {
  const endpoint = mediaUrl(env.MEDIA_S3_ENDPOINT);
  const bucket = env.MEDIA_PRIVATE_BUCKET?.trim();
  const accessKeyId = (env.MEDIA_PRIVATE_ACCESS_KEY_ID || env.MEDIA_S3_ACCESS_KEY_ID)?.trim();
  const secretAccessKey = (env.MEDIA_PRIVATE_SECRET_ACCESS_KEY || env.MEDIA_S3_SECRET_ACCESS_KEY)?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !bucketName.test(bucket)) return null;
  if (bucket === env.MEDIA_PUBLIC_BUCKET?.trim()) return null;
  return { endpoint, region: env.MEDIA_S3_REGION?.trim() || "auto", accessKeyId, secretAccessKey, bucket };
}

export function privateMediaOrigins(env: Env = process.env): string[] {
  const config = mediaPrivateConfig(env);
  return config ? [new URL(config.endpoint).origin] : [];
}
