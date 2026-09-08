import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import pg from "pg";
const base = "postgresql://clube_local:local-development-only@127.0.0.1:55482/";
const name = `catalog_media_test_${Date.now()}`;
const admin = new pg.Client({ connectionString: base + "catalog" });
await admin.connect();
await admin.query(`CREATE DATABASE "${name}"`);
const db = new pg.Client({ connectionString: base + name });
await db.connect();
const appDsn = "postgresql://postgres:postgres@127.0.0.1:54382/postgres";
const app = new pg.Client({ connectionString: appDsn });
await app.connect();
const objects = new Map<string, Buffer>();
const server = createServer(async (req, res) => {
  const path = new URL(req.url!, "http://localhost").pathname;
  if (req.method === "PUT") {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    objects.set(path, Buffer.concat(chunks));
    res.end();
  } else if (req.method === "GET" && objects.has(path)) {
    const body = objects.get(path)!;
    res.setHeader("Content-Length", body.length);
    res.end(body);
  } else if (req.method === "DELETE") {
    objects.delete(path);
    res.statusCode = 204;
    res.end();
  } else {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const env = {
  ...process.env,
  CATALOG_DATABASE_URL: base + name,
  APP_DATABASE_URL: appDsn,
  CATALOG_S3_ENDPOINT: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
  CATALOG_S3_BUCKET: "fixture",
  CATALOG_S3_REGION: "us-east-1",
  CATALOG_S3_ACCESS_KEY: "local-test",
  CATALOG_S3_SECRET_KEY: "local-test",
  CATALOG_MEDIA_PUBLIC_URL: "https://media.example.invalid",
  CATALOG_CDN_MODE: "none",
};
async function run(file: string, args: string[]) {
  const child = spawn(
    process.execPath,
    [
      "--experimental-strip-types",
      resolve(`apps/catalog-worker/src/${file}.ts`),
      ...args,
    ],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error(output)),
    );
  });
}
let directory: string | undefined;
try {
  await run("cli", ["migrate"]);
  const id = randomUUID(),
    legacyId = randomUUID();
  const title = `Original media fixture ${id}`;
  await db.query("INSERT INTO catalog_index(id,title) VALUES($1,$2)", [
    id,
    title,
  ]);
  const job = (
    await db.query(
      "INSERT INTO catalog_jobs(game_id,state) VALUES($1,'manual_review') RETURNING id",
      [id],
    )
  ).rows[0].id;
  directory = await mkdtemp(join(tmpdir(), "clube-media-test-"));
  const file = join(directory, "original.png"),
    manifestFile = join(directory, "rights.json");
  const bytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jBz8AAAAASUVORK5CYII=",
    "base64",
  );
  const key = `${id}/${createHash("sha256").update(bytes).digest("hex")}.png`;
  await writeFile(file, bytes);
  // Synthetic manifest verifies enforcement only; never imported into the real pilot catalog.
  await writeFile(
    manifestFile,
    JSON.stringify({
      gameId: id,
      key,
      mime: "image/png",
      sourceUrl: "https://example.invalid/original-fixture",
      rightsUrl: "https://example.invalid/fixture-license",
      license: "CC0",
      attribution: "Local original test fixture",
    }),
  );
  await run("ingest-media", [file, manifestFile]);
  await assert.rejects(stat(file), { code: "ENOENT" });
  assert.equal(objects.size, 1);
  const image = `${env.CATALOG_MEDIA_PUBLIC_URL}/${key}`;
  const game = {
    id,
    title,
    aliases: [],
    description: "",
    release_year: null,
    duration_hours: null,
    average_rating: null,
    genres: [],
    platforms: [],
    image_url: image,
    screenshot_urls: [],
    trailer_url: null,
    revision: 1,
  };
  const evidence = ["title", "image_url"].map((field) => ({
    field,
    value: field === "title" ? title : image,
    url: "https://commons.wikimedia.org/wiki/Test_fixture",
    collectedAt: new Date().toISOString(),
    license: "CC0",
    confidence: 1,
  }));
  const candidate = (
    await db.query(
      "INSERT INTO catalog_candidates(job_id,payload,review,human_decision,human_decided_at,human_decided_by) VALUES($1,$2,$3,'approved',now(),'local-media-test') RETURNING id",
      [
        job,
        JSON.stringify({
          game,
          evidence,
          model: "inert-test-fixture",
          promptVersion: "test",
        }),
        JSON.stringify({
          approved: true,
          issues: [],
          checkedUrls: ["https://commons.wikimedia.org/wiki/Test_fixture"],
        }),
      ],
    )
  ).rows[0].id;
  await run("publish", [candidate]);
  // A mapped legacy UUID, including its existing FK, must not be replaced by projection/takedown.
  await app.query("INSERT INTO games(id,title,image_url) VALUES($1,$2,$3)", [
    legacyId,
    title,
    image,
  ]);
  await app.query(
    "INSERT INTO catalog_game_links(catalog_id,game_id,revision) VALUES($1,$2,0)",
    [id, legacyId],
  );
  const user = (
    await app.query("SELECT id FROM auth.users ORDER BY created_at LIMIT 1")
  ).rows[0]?.id;
  assert.ok(user, "Run local API fixtures first");
  await app.query("INSERT INTO backlogs(user_id,game_id) VALUES($1,$2)", [
    user,
    legacyId,
  ]);
  await app.query("SELECT public.project_catalog_game($1)", [
    JSON.stringify(game),
  ]);
  await run("takedown", [key, "Local test removal"]);
  assert.equal(objects.size, 1, "Preview must not delete");
  await run("takedown", [key, "Local test removal", "--apply"]);
  assert.equal(objects.size, 0);
  await run("takedown", [key, "Retry same removal", "--apply"]);
  const published = (
    await db.query("SELECT payload,revision FROM published_games WHERE id=$1", [
      id,
    ])
  ).rows[0];
  assert.equal(published.payload.image_url, null);
  assert.equal(
    published.revision,
    2,
    "Retry must not create duplicate versions",
  );
  const projected = (
    await app.query("SELECT id,image_url FROM games WHERE id=$1", [legacyId])
  ).rows[0];
  assert.equal(projected.image_url, "/game-placeholder.svg");
  assert.equal(
    (
      await app.query(
        "SELECT 1 FROM backlogs WHERE user_id=$1 AND game_id=$2",
        [user, legacyId],
      )
    ).rowCount,
    1,
  );
  await writeFile(file, bytes);
  await assert.rejects(
    run("ingest-media", [file, manifestFile]),
    /Takedown is active/,
  );
  assert.ok((await stat(file)).size > 0);
  console.log(
    JSON.stringify({
      event: "media_lifecycle_verified",
      database: name,
      verifiedUpload: true,
      previewSafe: true,
      takedownRetryIdempotent: true,
      legacyBacklogPreserved: true,
      reuploadDenied: true,
      cloudRequests: 0,
    }),
  );
} finally {
  await app.end();
  await db.end();
  await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.end();
  if (directory) await rm(directory, { recursive: true, force: true });
  await new Promise<void>((r) => server.close(() => r()));
}
