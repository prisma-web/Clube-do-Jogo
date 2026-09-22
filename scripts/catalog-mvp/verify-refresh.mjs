// Explicit live-source test of metadata-only preservation for one allowed game.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const read = async () =>
  JSON.parse(await readFile(resolve(dir, "catalog.json"), "utf8"));
const before = await read(),
  id = before.games.find((g) => g.title === "Hades").id;
const media = (game) => ({
  image: game.image_url,
  synopsis: game.description,
  trailer: game.trailer_url,
  cover: game.provenance.cover,
  synopsisSource: game.provenance.synopsis,
});
const hash = async () =>
  createHash("sha256")
    .update(await readFile(resolve(dir, "covers", id + ".webp")))
    .digest("hex");
const originalHash = await hash();
const code = await new Promise((done, fail) => {
  const p = spawn(
    process.execPath,
    [
      "--max-old-space-size=256",
      "scripts/catalog-mvp/build.mjs",
      "refresh",
      "--id",
      id,
    ],
    { stdio: "inherit", env: { ...process.env, CATALOG_LOCAL_DIR: dir } },
  );
  p.once("error", fail);
  p.once("exit", done);
});
const after = await read();
assert.deepEqual(
  media(after.games.find((g) => g.id === id)),
  media(before.games.find((g) => g.id === id)),
);
assert.equal(await hash(), originalHash);
assert.equal(
  code,
  0,
  "The live-source refresh did not finish. Accepted content was preserved; inspect source cooldowns before retrying.",
);
assert.notEqual(
  after.games.find((g) => g.id === id).provenance.metadataCheckedAt,
  before.games.find((g) => g.id === id).provenance.metadataCheckedAt,
);
console.log(
  JSON.stringify({
    metadataRefreshed: id,
    coverBytesUnchanged: true,
    synopsisUnchanged: true,
    trailerUnchanged: true,
  }),
);
