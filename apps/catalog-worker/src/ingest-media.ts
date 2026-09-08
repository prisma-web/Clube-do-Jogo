import { readFile, unlink } from "node:fs/promises";
import { database } from "./db.ts";
import { uploadVerified } from "./storage.ts";
import { uuidPattern } from "../../../packages/catalog-contracts/src/index.ts";
const [file, manifestFile] = process.argv.slice(2);
if (!file || !manifestFile)
  throw Error("Usage: ingest-media.ts FILE RIGHTS_MANIFEST.json");
const manifest = JSON.parse(await readFile(manifestFile, "utf8")) as {
  gameId: string;
  sourceUrl: string;
  license: string;
  key: string;
  mime: string;
};
if (
  !uuidPattern.test(manifest.gameId) ||
  !["image/jpeg", "image/png", "image/webp"].includes(manifest.mime) ||
  !manifest.key.startsWith(`${manifest.gameId}/`)
)
  throw Error("Invalid media manifest");
if (new URL(manifest.sourceUrl).protocol !== "https:")
  throw Error("Source must be HTTPS");
const db = database();
try {
  if (
    !(
      await db.query("SELECT 1 FROM catalog_index WHERE id=$1", [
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
  await db.query(
    `INSERT INTO media_manifests(object_key,game_id,sha256,bytes,mime,source_url,license,status) VALUES($1,$2,$3,$4,$5,$6,$7,'active') ON CONFLICT(object_key) DO UPDATE SET sha256=EXCLUDED.sha256,bytes=EXCLUDED.bytes,source_url=EXCLUDED.source_url,license=EXCLUDED.license,status='active'`,
    [
      uploaded.key,
      manifest.gameId,
      uploaded.sha256,
      uploaded.bytes,
      uploaded.mime,
      manifest.sourceUrl,
      uploaded.license,
    ],
  );
  await unlink(file);
  console.log(JSON.stringify({ event: "media_committed", ...uploaded }));
} finally {
  await db.end();
}
