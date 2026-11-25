/**
 * Minimal S3 client for the media bucket (Cloudflare R2; local Supabase Storage's S3 endpoint in
 * development): put, head, delete and presigned URLs, signed with SigV4 by aws4fetch.
 * Path-style URLs (<endpoint>/<bucket>/<key>), which both R2 and Supabase Storage accept.
 *
 * Server and scripts only: it holds the secret key. No "server-only" import so Node scripts
 * (scripts/catalog-mvp/publish-media.mjs, scripts/media/migrate-avatars.mjs) can load it too;
 * app code reaches it through lib/media.ts, which is server-only.
 */
import { AwsClient } from "aws4fetch";
// Type-only: erased when Node scripts run this file with type stripping.
import type { MediaS3Config } from "./media-config";

const keyPattern = /^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/i;
/** Object keys are plain relative paths: no "..", no empty segments, no leading slash. */
export function validMediaKey(key: string) {
  return key.length <= 512 && keyPattern.test(key) && !key.split("/").includes("..");
}

export interface PutOptions {
  contentType: string;
  /** Content-addressed objects never change: cache them for a year by default. */
  cacheControl?: string;
  /** Hex SHA-256 of the body: the store verifies it (x-amz-content-sha256). */
  sha256?: string;
}
export interface HeadResult {
  size: number;
  contentType: string | null;
  etag: string | null;
  cacheControl: string | null;
}
export interface MediaS3Client {
  put(key: string, body: Uint8Array, options: PutOptions): Promise<void>;
  head(key: string): Promise<HeadResult | null>;
  delete(key: string): Promise<void>;
  /** A time-limited URL for GET or PUT of one key (seconds, at most 7 days). */
  presign(key: string, options?: { method?: "GET" | "PUT"; expiresIn?: number; contentType?: string }): Promise<string>;
}

export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

export class MediaStorageError extends Error {
  // A plain field, not a parameter property: Node's type stripping only erases annotations.
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "MediaStorageError";
    this.status = status;
  }
}

export function createMediaS3Client(
  config: MediaS3Config,
  { timeoutMs = 30_000, fetch: fetcher = fetch }: { timeoutMs?: number; fetch?: typeof fetch } = {},
): MediaS3Client {
  const aws = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: config.region,
    retries: 2,
  });
  const objectUrl = (key: string) => {
    if (!validMediaKey(key)) throw new Error("Invalid media key");
    return `${config.endpoint}/${encodeURIComponent(config.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  };
  async function send(key: string, init: RequestInit) {
    const signed = await aws.sign(objectUrl(key), init);
    return fetcher(signed, { signal: AbortSignal.timeout(timeoutMs) });
  }
  async function failure(response: Response, action: string) {
    // S3 error bodies are XML with a <Code>; never echo request headers (they hold the signature).
    const text = await response.text().catch(() => "");
    const code = /<Code>([^<]{1,64})<\/Code>/.exec(text)?.[1];
    return new MediaStorageError(`${action} failed: HTTP ${response.status}${code ? ` ${code}` : ""}`, response.status);
  }
  return {
    async put(key, body, { contentType, cacheControl = IMMUTABLE_CACHE, sha256 }) {
      const headers: Record<string, string> = {
        "content-type": contentType,
        "cache-control": cacheControl,
        "content-length": String(body.byteLength),
      };
      if (sha256) headers["x-amz-content-sha256"] = sha256;
      const response = await send(key, { method: "PUT", headers, body: body as BodyInit });
      if (!response.ok) throw await failure(response, "PUT");
      await response.body?.cancel();
    },
    async head(key) {
      const response = await send(key, { method: "HEAD" });
      if (response.status === 404) return null;
      if (!response.ok) throw await failure(response, "HEAD");
      return {
        size: Number(response.headers.get("content-length") || 0),
        contentType: response.headers.get("content-type"),
        etag: response.headers.get("etag"),
        cacheControl: response.headers.get("cache-control"),
      };
    },
    async delete(key) {
      const response = await send(key, { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw await failure(response, "DELETE");
      await response.body?.cancel();
    },
    async presign(key, { method = "GET", expiresIn = 900, contentType } = {}) {
      if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604_800) throw new Error("Invalid expiry");
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(expiresIn));
      const signed = await aws.sign(url.href, {
        method,
        headers: contentType ? { "content-type": contentType } : undefined,
        aws: { signQuery: true },
      });
      return signed.url;
    },
  };
}
