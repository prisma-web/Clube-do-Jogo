import { AwsClient } from "aws4fetch";
import type { MediaS3Config } from "./media-config";

const keyPattern = /^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/i;
export function validMediaKey(key: string) {
  return key.length <= 512 && keyPattern.test(key) && !key.split("/").includes("..");
}

export interface PutOptions {
  contentType: string;
  cacheControl?: string;
  sha256?: string;
}
export interface HeadResult {
  size: number;
  contentType: string | null;
  etag: string | null;
  cacheControl: string | null;
}
export interface PresignOptions {
  method?: "GET" | "PUT";
  expiresIn?: number;
  contentType?: string;
  signedAt?: Date;
}
export interface MediaS3Client {
  put(key: string, body: Uint8Array, options: PutOptions): Promise<void>;
  head(key: string): Promise<HeadResult | null>;
  delete(key: string): Promise<void>;
  presign(key: string, options?: PresignOptions): Promise<string>;
}

export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
export const PRIVATE_IMMUTABLE_CACHE = "private, max-age=31536000, immutable";

export class MediaStorageError extends Error {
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
    async presign(key, { method = "GET", expiresIn = 900, contentType, signedAt } = {}) {
      if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604_800) throw new Error("Invalid expiry");
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(expiresIn));
      const signed = await aws.sign(url.href, {
        method,
        headers: contentType ? { "content-type": contentType } : undefined,
        aws: { signQuery: true, ...(signedAt ? { datetime: signedAt.toISOString().replace(/[:-]|\.\d{3}/g, "") } : {}) },
      });
      return signed.url;
    },
  };
}
