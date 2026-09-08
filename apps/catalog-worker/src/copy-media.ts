import { createHash } from "node:crypto";
import { database } from "./db.ts";
import { s3Storage } from "./storage.ts";
const target = {
  bucket: process.env.TARGET_S3_BUCKET,
  endpoint: process.env.TARGET_S3_ENDPOINT,
  region: process.env.TARGET_S3_REGION,
  accessKey: process.env.TARGET_S3_ACCESS_KEY,
  secretKey: process.env.TARGET_S3_SECRET_KEY,
};
if (
  !target.bucket ||
  !target.endpoint ||
  !target.accessKey ||
  !target.secretKey
)
  throw Error("Explicit TARGET_S3_* destination is required");
const source = s3Storage(),
  destination = s3Storage(target),
  db = database();
let cursor = "";
let copied = 0;
try {
  for (;;) {
    const { rows } = await db.query(
      "SELECT * FROM media_manifests WHERE status='active' AND object_key>$1 ORDER BY object_key LIMIT 100",
      [cursor],
    );
    for (const manifest of rows) {
      if (Number(manifest.bytes) > 20_000_000)
        throw Error("Object exceeds memory batch cap");
      const bytes = await source.get(manifest.object_key);
      const verified = (body: Uint8Array) =>
        body.length === Number(manifest.bytes) &&
        createHash("sha256").update(body).digest("hex") === manifest.sha256;
      if (!verified(bytes))
        throw Error(`Source hash mismatch: ${manifest.object_key}`);
      await destination.put(manifest.object_key, bytes, manifest.mime, {
        sha256: manifest.sha256,
        license: manifest.license,
      });
      if (!verified(await destination.get(manifest.object_key)))
        throw Error(`Destination hash mismatch: ${manifest.object_key}`);
      copied++;
      cursor = manifest.object_key;
    }
    if (rows.length < 100) break;
  }
  console.log(
    JSON.stringify({
      event: "media_copy_verified",
      copied,
      sourceDeleted: false,
    }),
  );
} finally {
  await db.end();
}
