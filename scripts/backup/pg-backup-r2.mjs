#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { encryptFile } from "./backup-crypto.mjs";
import { pgPassword, withPgAuth } from "./pg-auth.mjs";
import { createBackupStore } from "./r2.mjs";
import { backupKey, BACKUP_PREFIX, expiredBackups, retentionDays } from "./retention.mjs";

const secrets = [process.env.BACKUP_DB_URL, pgPassword(process.env.BACKUP_DB_URL), process.env.BACKUP_ENCRYPTION_KEY, process.env.MEDIA_S3_SECRET_ACCESS_KEY, process.env.MEDIA_PRIVATE_SECRET_ACCESS_KEY].filter(Boolean);
const redact = (text) => secrets.reduce((clean, secret) => clean.split(secret).join("***"), String(text));

function dump(databaseUrl, output) {
  return withPgAuth(databaseUrl, (dbname, env) => new Promise((resolve, reject) => {
    const child = spawn(process.env.PG_DUMP || "pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--file", output, `--dbname=${dbname}`], {
      env,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let errors = "";
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    child.on("error", (error) => reject(new Error(`pg_dump não iniciou: ${error.code || "erro"}`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump saiu com ${code}: ${redact(errors).trim().slice(-500)}`))));
  }));
}

async function main() {
  const databaseUrl = process.env.BACKUP_DB_URL;
  const secret = process.env.BACKUP_ENCRYPTION_KEY;
  const config = mediaPrivateConfig(process.env);
  if (!databaseUrl) throw new Error("Defina BACKUP_DB_URL.");
  if (!secret) throw new Error("Defina BACKUP_ENCRYPTION_KEY.");
  if (!config) throw new Error("Defina MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves do bucket privado.");
  const days = retentionDays(process.env.BACKUP_RETENTION_DAYS);
  const store = createBackupStore(config);
  const now = new Date();
  const work = await mkdtemp(join(tmpdir(), "cdj-backup-"));
  try {
    const plain = join(work, "clube.dump");
    const sealed = join(work, "clube.dump.enc");
    await dump(databaseUrl, plain);
    const dumped = (await stat(plain)).size;
    await encryptFile(plain, sealed, secret);
    await rm(plain);
    const key = backupKey(now);
    const uploaded = await store.putFile(key, sealed);
    const expired = expiredBackups((await store.list(BACKUP_PREFIX)).map((object) => object.key), now, days);
    for (const old of expired) await store.delete(old);
    console.log(JSON.stringify({ key, bucket: config.bucket, dumpBytes: dumped, encryptedBytes: uploaded, retentionDays: days, pruned: expired }, null, 2));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Backup falhou: ${redact(error instanceof Error ? error.message : error)}`);
  process.exitCode = 1;
});
