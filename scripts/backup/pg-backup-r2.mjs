#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { encryptFile } from "./backup-crypto.mjs";
import { identifyDatabase } from "./identity.mjs";
import { isPooled, pgPassword, redactConnection, withPgAuth } from "./pg-auth.mjs";
import { createBackupStore } from "./r2.mjs";
import { backupKey, BACKUP_PREFIX, expiredBackups, retentionDays } from "./retention.mjs";

const secrets = [process.env.BACKUP_DB_URL, pgPassword(process.env.BACKUP_DB_URL), process.env.BACKUP_ENCRYPTION_KEY, process.env.MEDIA_S3_SECRET_ACCESS_KEY, process.env.MEDIA_PRIVATE_SECRET_ACCESS_KEY].filter(Boolean);
const redact = (text) => redactConnection(secrets.reduce((clean, secret) => clean.split(secret).join("***"), String(text)), process.env.BACKUP_DB_URL);

function runPg(tool, binary, databaseUrl, args) {
  return withPgAuth(databaseUrl, (dbname, env) => new Promise((resolve, reject) => {
    const child = spawn(binary || tool, [...args, `--dbname=${dbname}`], { env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    child.on("error", (error) => reject(new Error(`${tool} não iniciou: ${error.code || "erro"}`)));
    child.on("close", (code) => (code === 0 ? resolve(output.trim()) : reject(new Error(`${tool} saiu com ${code}: ${redact(errors).trim().slice(-500)}`))));
  }));
}

const query = (databaseUrl) => (sql) => runPg("psql", process.env.PSQL, databaseUrl, ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", sql]);
const dump = (databaseUrl, output) => runPg("pg_dump", process.env.PG_DUMP, databaseUrl, ["--format=custom", "--no-owner", "--no-acl", "--file", output]);

async function main() {
  const databaseUrl = process.env.BACKUP_DB_URL;
  const secret = process.env.BACKUP_ENCRYPTION_KEY;
  const config = mediaPrivateConfig(process.env);
  if (!databaseUrl) throw new Error("Defina BACKUP_DB_URL.");
  if (!secret) throw new Error("Defina BACKUP_ENCRYPTION_KEY.");
  if (!config) throw new Error("Defina MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves do bucket privado.");
  const days = retentionDays(process.env.BACKUP_RETENTION_DAYS);
  const store = createBackupStore(config);
  const database = { ...(await identifyDatabase(query(databaseUrl))), pooled: isPooled(databaseUrl) };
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
    const expired = database.inStep ? expiredBackups((await store.list(BACKUP_PREFIX)).map((object) => object.key), now, days) : [];
    for (const old of expired) await store.delete(old);
    console.log(JSON.stringify({ database, key, bucket: config.bucket, dumpBytes: dumped, encryptedBytes: uploaded, retentionDays: days, pruned: expired }, null, 2));
    if (!database.inStep) {
      throw new Error(`O dump foi salvo e nenhum backup antigo foi apagado, mas o histórico não bate com o repositório (faltam no banco: ${database.pending.join(", ") || "nenhuma"}; só no banco: ${database.unknown.join(", ") || "nenhuma"}). Ou uma migração não foi aplicada, ou BACKUP_DB_URL não é o banco que o CI migra.`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Backup falhou: ${redact(error instanceof Error ? error.message : error)}`);
  process.exitCode = 1;
});
