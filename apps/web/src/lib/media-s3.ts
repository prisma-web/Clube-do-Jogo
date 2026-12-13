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
  get(key: string): Promise<Uint8Array | null>;
  list(prefix: string, limit?: number): Promise<string[]>;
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
    async get(key) {
      const response = await send(key, { method: "GET" });
      if (response.status === 404) return null;
      if (!response.ok) throw await failure(response, "GET");
      return new Uint8Array(await response.arrayBuffer());
    },
    async list(prefix, limit = Infinity) {
      const keys: string[] = [];
      let token = "";
      while (keys.length < limit) {
        const url = new URL(`${config.endpoint}/${encodeURIComponent(config.bucket)}`);
        url.searchParams.set("list-type", "2");
        url.searchParams.set("prefix", prefix);
        if (token) url.searchParams.set("continuation-token", token);
        const signed = await aws.sign(url.href, { method: "GET" });
        const response = await fetcher(signed, { signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) throw await failure(response, "LIST");
        const xml = await response.text();
        for (const match of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(match[1].replace(/&amp;/g, "&"));
        const next = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1];
        if (!next || !/<IsTruncated>true<\/IsTruncated>/.test(xml)) break;
        token = next.replace(/&amp;/g, "&");
      }
      return keys.slice(0, limit);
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
