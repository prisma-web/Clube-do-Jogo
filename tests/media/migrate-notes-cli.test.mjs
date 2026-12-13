import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CONFIGURED = {
  MEDIA_S3_ENDPOINT: "https://s3.example.invalid",
  MEDIA_PRIVATE_BUCKET: "clubedojogo-private",
  MEDIA_S3_ACCESS_KEY_ID: "id",
  MEDIA_S3_SECRET_ACCESS_KEY: "secret",
  NOTE_IMAGES_DB_URL: "postgresql://nobody@127.0.0.1:1/postgres",
};

function run(args, env = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(MEDIA_|NOTE_IMAGES_|SUPABASE_DB)/.test(name)));
  const result = spawnSync("npm", ["run", "--silent", "media:migrate-notes", "--", ...args], {
    cwd: root,
    env: { ...clean, ...env },
    encoding: "utf8",
    timeout: 60_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  assert.doesNotMatch(output, /ERR_MODULE_NOT_FOUND|ERR_UNKNOWN_FILE_EXTENSION|SyntaxError/);
  return { status: result.status, output };
}

test("the npm entry point loads every module and explains a missing configuration", () => {
  const { status, output } = run([]);
  assert.equal(status, 1);
  assert.match(output, /Configure MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET/);
  assert.match(output, /app 3\.8\.1/);
});

test("help names the app version rule and the confirmation flag", () => {
  const { status, output } = run(["--help"]);
  assert.equal(status, 0);
  assert.match(output, /--confirm-apps-updated/);
  assert.match(output, /primeira versão do app depois da 3\.8\.1/);
});

test("--execute without the app confirmation stops before touching the bucket or the database", () => {
  const { status, output } = run(["--execute"], CONFIGURED);
  assert.equal(status, 2);
  assert.match(output, /Recusado: --execute precisa de --confirm-apps-updated/);
  assert.doesNotMatch(output, /ECONNREFUSED/);
});

test("dry run and confirmed --execute both reach the database connection", () => {
  for (const args of [[], ["--execute", "--confirm-apps-updated"]]) {
    const { status, output } = run(args, CONFIGURED);
    assert.notEqual(status, 0);
    assert.match(output, /ECONNREFUSED/, args.join(" "));
  }
});
