import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { s3Storage } from "../../../apps/catalog-worker/src/storage.ts";
test("S3 adapter transfers verified bytes between buckets using signed wire requests", async () => {
  const objects = new Map<string, Buffer>();
  const signed: string[] = [];
  const server = createServer(async (req, res) => {
    const key = new URL(req.url!, "http://localhost").pathname;
    signed.push(req.headers.authorization || "");
    if (req.method === "PUT") {
      const parts: Buffer[] = [];
      for await (const chunk of req) parts.push(Buffer.from(chunk));
      objects.set(key, Buffer.concat(parts));
      res.writeHead(200, { ETag: '"local-etag"' });
      res.end();
    } else if (req.method === "GET" && objects.has(key)) {
      const body = objects.get(key)!;
      res.writeHead(200, {
        "Content-Length": body.length,
        "Content-Type": "application/octet-stream",
      });
      res.end(body);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const config = {
    endpoint: `http://127.0.0.1:${port}`,
    region: "us-east-1",
    accessKey: "local-test",
    secretKey: "local-test-only",
  };
  try {
    const source = s3Storage({ ...config, bucket: "source" }),
      destination = s3Storage({ ...config, bucket: "destination" });
    const bytes = Buffer.from("Original licensed fixture, no external media.");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await source.put("test/object", bytes, "application/octet-stream", {
      sha256,
    });
    await destination.put(
      "test/object",
      await source.get("test/object"),
      "application/octet-stream",
      { sha256 },
    );
    assert.deepEqual(Buffer.from(await destination.get("test/object")), bytes);
    assert.ok(signed.every((value) => value.startsWith("AWS4-HMAC-SHA256 ")));
    assert.equal(objects.size, 2);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
