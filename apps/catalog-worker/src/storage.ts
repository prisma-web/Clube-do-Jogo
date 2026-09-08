import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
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
}
export function s3Storage(): ObjectStorage {
  const bucket = process.env.CATALOG_S3_BUCKET;
  if (!bucket) throw Error("CATALOG_S3_BUCKET required");
  const client = new S3Client({
    endpoint: process.env.CATALOG_S3_ENDPOINT,
    region: process.env.CATALOG_S3_REGION || "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.CATALOG_S3_ACCESS_KEY!,
      secretAccessKey: process.env.CATALOG_S3_SECRET_KEY!,
    },
  });
  return {
    async put(key, body, mime, metadata) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: mime,
          Metadata: metadata,
        }),
      );
    },
    async get(key) {
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!result.Body) throw Error("Empty remote object");
      return result.Body.transformToByteArray();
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
  if (info.size > 20_000_000) throw Error("Artifact exceeds microbatch limit");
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
