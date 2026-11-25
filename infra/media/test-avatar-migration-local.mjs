// scripts/media/migrate-avatars.mjs against the local Supabase Storage bucket, with image links
// served by a fixture server here: dry run uploads nothing, --execute stores WebP copies
// (≤ 512 px, ≤ 200 KB, aspect kept) and prints guarded UPDATEs, a second run is identical, and bad
// links (404, SVG, HTML, oversized) are reported, not copied. Local stack only.
//   npm run test:avatar-migration
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { mediaConfig } from "../../apps/web/src/lib/media-config.ts";
import { createMediaS3Client } from "../../apps/web/src/lib/media-s3.ts";
import { localMediaEnv } from "./local-storage.mjs";

const fixtures = {
  "/big.jpg": ["image/jpeg", await sharp({ create: { width: 2400, height: 1600, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 60 } } }).jpeg({ quality: 95 }).toBuffer()],
  "/small.png": ["image/png", await sharp({ create: { width: 96, height: 96, channels: 4, background: "#36c" } }).png().toBuffer()],
  "/vector.svg": ["image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
  "/page.html": ["text/html", Buffer.from("<html></html>")],
  "/huge.png": ["image/png", Buffer.alloc(6_000_000)],
};
const server = createServer((request, response) => {
  if (request.url === "/moved") {
    response.writeHead(302, { location: "/small.png" });
    return response.end();
  }
  const fixture = fixtures[request.url];
  if (!fixture) {
    response.writeHead(404);
    return response.end();
  }
  response.writeHead(200, { "content-type": fixture[0] });
  response.end(fixture[1]);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const id = (n) => `00000000-0000-4000-9501-${String(n).padStart(12, "0")}`;
const profiles = [
  { id: id(1), avatar_url: `${base}/big.jpg` },
  { id: id(2), avatar_url: `${base}/small.png` },
  { id: id(3), avatar_url: `${base}/moved` },
  { id: id(4), avatar_url: `${base}/vector.svg` },
  { id: id(5), avatar_url: `${base}/page.html` },
  { id: id(6), avatar_url: `${base}/missing.png` },
  { id: id(7), avatar_url: `${base}/huge.png` },
  { id: id(8), avatar_url: `${localMediaEnv("clubedojogo-public").MEDIA_PUBLIC_URL}/avatars/${id(8)}/${"a".repeat(64)}.webp` },
];
const work = await mkdtemp(join(tmpdir(), "avatar-migration-"));
const input = join(work, "profiles.json");
await writeFile(input, JSON.stringify(profiles));
const script = resolve("scripts/media/migrate-avatars.mjs");
// Asynchronous: the fixture server above answers from this same process.
const run = (...extra) =>
  new Promise((done, fail) => {
    const child = spawn(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", script, "--local", "--input", input, "--allow-insecure-sources", ...extra]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.once("error", fail);
    child.once("close", (status) => {
      const report = JSON.parse(stderr.slice(stderr.indexOf("{"), stderr.lastIndexOf("}") + 1));
      done({ status, stdout, stderr, report });
    });
  });
const client = createMediaS3Client(mediaConfig(localMediaEnv("clubedojogo-public")));
try {
  const dry = await run();
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.report.wouldCopy, 3);
  assert.equal(dry.report.copied, 0);
  assert.equal(dry.report.alreadyCopied, 1);
  assert.equal(dry.report.failed, 4);
  assert.deepEqual(dry.report.reasons, { "type_image/svg+xml": 1, "type_text/html": 1, http_404: 1, too_large: 1 });
  assert.equal(dry.stdout, "", "a dry run prints no SQL");

  const out = join(work, "updates.sql");
  const wet = await run("--execute", "--out", out);
  assert.equal(wet.status, 0, wet.stderr);
  assert.equal(wet.report.copied, 3);
  const updates = wet.stdout.split("\n").filter((line) => line.startsWith("UPDATE"));
  assert.equal(updates.length, 3);
  for (const line of updates) {
    const [, url, profile, old] = /SET avatar_url = '([^']+)' WHERE id = '([^']+)' AND avatar_url = '([^']+)';/.exec(line);
    assert.equal(profiles.find((p) => p.id === profile)?.avatar_url, old, "guarded by the copied link");
    const key = url.slice(mediaConfig(localMediaEnv("clubedojogo-public")).publicUrl.length + 1);
    assert.match(key, new RegExp(`^avatars/${profile}/[0-9a-f]{64}\\.webp$`));
    const head = await client.head(key);
    assert.ok(head && head.size <= 200_000, key);
    const meta = await sharp(Buffer.from(await (await fetch(url)).arrayBuffer())).metadata();
    assert.equal(meta.format, "webp");
    assert.ok(Math.max(meta.width, meta.height) <= 512);
    if (profile === id(1)) assert.deepEqual([meta.width, meta.height], [512, 341], "aspect ratio kept for avatar_crop");
  }
  const again = await run("--execute", "--out", out);
  assert.equal(again.stdout, wet.stdout, "re-runnable: same objects, same SQL");
  console.log(`avatar migration: 3 copied (${wet.report.storedBytes} bytes from ${wet.report.sourceBytes}), 4 refused, 1 already copied; re-run identical`);
} finally {
  server.close();
  await rm(work, { recursive: true, force: true });
}
