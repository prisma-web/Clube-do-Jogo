// The media S3 client (apps/web/src/lib/media-s3.ts) against the local Supabase Storage S3
// endpoint: put, head, public read, presigned GET and PUT, delete. Local stack only.
//   npm run test:media-storage
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mediaConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client, IMMUTABLE_CACHE } from "../../apps/web/src/lib/media-s3.ts";
import { dropLocalBucket, ensureLocalBucket, localMediaEnv } from "./local-storage.mjs";

const bucket = `media-test-${Date.now()}`;
await ensureLocalBucket(bucket);
try {
  const config = mediaConfig(localMediaEnv(bucket));
  assert.ok(config, "local MEDIA_* config");
  const client = createMediaS3Client(config);
  const body = randomBytes(4096);
  const sha256 = createHash("sha256").update(body).digest("hex");
  const key = `avatars/test/${sha256}.webp`;

  assert.equal(await client.head(key), null, "missing object");
  await client.put(key, body, { contentType: "image/webp", sha256 });
  const head = await client.head(key);
  assert.equal(head?.size, body.length);
  assert.equal(head?.contentType, "image/webp");

  const publicRead = await fetch(`${config.publicUrl}/${key}`);
  assert.equal(publicRead.status, 200, "public URL");
  assert.equal(publicRead.headers.get("cache-control"), IMMUTABLE_CACHE);
  assert.deepEqual(Buffer.from(await publicRead.arrayBuffer()), body);

  const signedGet = await fetch(await client.presign(key, { expiresIn: 60 }));
  assert.equal(signedGet.status, 200, "presigned GET");
  assert.deepEqual(Buffer.from(await signedGet.arrayBuffer()), body);

  const otherKey = `clubs/test/${"b".repeat(64)}.png`;
  const signedPut = await fetch(await client.presign(otherKey, { method: "PUT", expiresIn: 60, contentType: "image/png" }), {
    method: "PUT",
    headers: { "content-type": "image/png" },
    body: Buffer.from("png"),
  });
  assert.ok(signedPut.ok, `presigned PUT: HTTP ${signedPut.status}`);
  assert.equal((await client.head(otherKey))?.size, 3);

  // x-amz-content-sha256 is verified by R2 (and S3), not by the local Supabase Storage: not tested here.

  await client.delete(key);
  await client.delete(otherKey);
  assert.equal(await client.head(key), null, "deleted");
  await client.delete(key); // deleting again is fine
  console.log("media storage: put, head, public read, presigned GET/PUT and delete OK");
} finally {
  await dropLocalBucket(bucket);
}
