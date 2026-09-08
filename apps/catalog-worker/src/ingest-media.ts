import { readFile, unlink } from "node:fs/promises";
import { database } from "./db.ts";
import { uploadVerified } from "./storage.ts";
import { uuidPattern } from "../../../packages/catalog-contracts/src/index.ts";
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
const [file, manifestFile] = process.argv.slice(2);
if (!file || !manifestFile)
  throw Error("Usage: ingest-media.ts FILE RIGHTS_MANIFEST.json");
const manifest = JSON.parse(await readFile(manifestFile, "utf8")) as {
  gameId: string;
  sourceUrl: string;
  license: string;
  key: string;
  mime: string;
  rightsUrl: string;
  attribution: string;
};
if (
  !uuidPattern.test(manifest.gameId) ||
  !["image/jpeg", "image/png", "image/webp"].includes(manifest.mime) ||
  !manifest.key.startsWith(`${manifest.gameId}/`)
)
  throw Error("Invalid media manifest");
if (new URL(manifest.sourceUrl).protocol !== "https:")
  throw Error("Source must be HTTPS");
const rights = new URL(manifest.rightsUrl);
if (
  rights.protocol !== "https:" ||
  rights.username ||
  rights.password ||
  !manifest.attribution?.trim() ||
  manifest.attribution.length > 2000
)
  throw Error("A rights document URL and attribution are required");
if ((await stat(file)).size > 20_000_000)
  throw Error("Artifact exceeds microbatch limit");
const bytes = await readFile(file);
const detected = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  ? "image/jpeg"
  : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
      ? "image/webp"
      : null;
if (detected !== manifest.mime)
  throw Error("File signature does not match the declared image MIME");
const hash = createHash("sha256").update(bytes).digest("hex");
if (!manifest.key.startsWith(`${manifest.gameId}/${hash}.`))
  throw Error(
    "Object key must be gameId/SHA256.extension to prevent overwrites",
  );
const db = database();
const client = await db.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    manifest.key,
  ]);
  const existing = await client.query(
    "SELECT status FROM media_manifests WHERE object_key=$1 FOR UPDATE",
    [manifest.key],
  );
  if (existing.rows[0]?.status === "removed")
    throw Error("Takedown is active; uploading this object is prohibited");
  if (
    !(
      await client.query("SELECT 1 FROM catalog_index WHERE id=$1", [
        manifest.gameId,
      ])
    ).rowCount
  )
    throw Error("Game not allowlisted");
  const uploaded = await uploadVerified(
    file,
    manifest.key,
    manifest.mime,
    manifest.license,
    { keepLocal: true },
  );
  await client.query(
    `INSERT INTO media_manifests(object_key,game_id,sha256,bytes,mime,source_url,license,status,rights_url,attribution) VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8,$9) ON CONFLICT(object_key) DO NOTHING`,
    [
      uploaded.key,
      manifest.gameId,
      uploaded.sha256,
      uploaded.bytes,
      uploaded.mime,
      manifest.sourceUrl,
      uploaded.license,
      manifest.rightsUrl,
      manifest.attribution,
    ],
  );
  await client.query("COMMIT");
  await unlink(file);
  console.log(JSON.stringify({ event: "media_committed", ...uploaded }));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await db.end();
}
