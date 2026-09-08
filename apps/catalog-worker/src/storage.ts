import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { readFile, unlink, stat } from "node:fs/promises";
export interface ObjectStorage {
  put(
    key: string,
    body: Uint8Array,
    mime: string,
    metadata: Record<string, string>,
  ): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  remove?(key: string): Promise<void>;
}
export function s3Storage(
  config: {
    bucket?: string;
    endpoint?: string;
    region?: string;
    accessKey?: string;
    secretKey?: string;
  } = {},
): ObjectStorage {
  const bucket = config.bucket || process.env.CATALOG_S3_BUCKET;
  if (!bucket) throw Error("CATALOG_S3_BUCKET required");
  const client = new S3Client({
    endpoint: config.endpoint || process.env.CATALOG_S3_ENDPOINT,
    region: config.region || process.env.CATALOG_S3_REGION || "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKey || process.env.CATALOG_S3_ACCESS_KEY!,
      secretAccessKey: config.secretKey || process.env.CATALOG_S3_SECRET_KEY!,
    },
  });
  return {
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
        abortSignal: AbortSignal.timeout(60000),
      });
    },
    async put(key, body, mime, metadata) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: mime,
          // Revalidate at origin; long-lived immutable caches obstruct rights takedowns.
          CacheControl: "public, max-age=0, must-revalidate",
          Metadata: metadata,
        }),
        { abortSignal: AbortSignal.timeout(60000) },
      );
    },
    async get(key) {
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
        { abortSignal: AbortSignal.timeout(60000) },
      );
      if (!result.Body) throw Error("Empty remote object");
      if (result.ContentLength && result.ContentLength > 20_000_000)
        throw Error("Remote object exceeds microbatch limit");
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        total += chunk.length;
        if (total > 20_000_000)
          throw Error("Remote object exceeds microbatch limit");
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    },
  };
}
export async function uploadVerified(
  file: string,
  key: string,
  mime: string,
  license: string,
  options: { storage?: ObjectStorage; keepLocal?: boolean } = {},
) {
  if (!["CC0", "CC-BY-4.0", "publisher-permission"].includes(license))
    throw Error("Media license not approved");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(key) || key.includes(".."))
    throw Error("Invalid object key");
  const info = await stat(file);
  if (!info.isFile() || info.size < 1 || info.size > 20_000_000)
    throw Error(
      "Artifact exceeds microbatch limit or is not a regular nonempty file",
    );
  const body = await readFile(file);
  const sha256 = createHash("sha256").update(body).digest("hex");
  const storage = options.storage || s3Storage();
  await storage.put(key, body, mime, { sha256, license });
  const downloaded = await storage.get(key);
  if (
    downloaded.length !== body.length ||
    createHash("sha256").update(downloaded).digest("hex") !== sha256
  )
    throw Error("Remote verification failed; local artifact retained");
  if (!options.keepLocal) await unlink(file);
  return { key, sha256, bytes: body.length, mime, license };
}
