#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cloudflareAccount, connectD1, copyD1, opsDatabaseName } from "./d1.mjs";
import { backupKey, BACKUPS, retentionDays } from "./retention.mjs";
import { inWorkDir, privateStore, prune, requireSettings, runMain, storeFiles } from "./store-backup.mjs";

async function main() {
  requireSettings("OPS_DB_BACKUP_TOKEN", "BACKUP_ENCRYPTION_KEY", "MEDIA_S3_ENDPOINT");
  retentionDays(process.env.BACKUP_RETENTION_DAYS);
  const store = privateStore();
  const name = await opsDatabaseName();
  const batch = await connectD1({ account: cloudflareAccount(process.env), token: process.env.OPS_DB_BACKUP_TOKEN, name, api: process.env.CLOUDFLARE_API_BASE_URL });
  const { sql, rows, history } = await copyD1(batch);
  const now = new Date();
  const key = backupKey(BACKUPS.ops, now);
  await inWorkDir("backup", async (work) => {
    const path = join(work, "ops.sql");
    await writeFile(path, sql, { mode: 0o600 });
    const sizes = await storeFiles(store, [{ key, path }]);
    const pruned = history.unknown.length ? [] : await prune(store, BACKUPS.ops, now);
    console.log(JSON.stringify({ source: "ops", database: { name, ...history }, key, sizes, tables: Object.keys(rows).length, pruned }, null, 2));
    if (history.pending.length) console.log(`::warning::O D1 ainda não tem ${history.pending.join(", ")}. Aplique antes de publicar o Worker.`);
    if (history.unknown.length) throw new Error(`A cópia foi salva e nenhum backup antigo foi apagado, mas o D1 tem migrações que o repositório não tem: ${history.unknown.join(", ")}.`);
  });
}

runMain("Backup do OPS_DB falhou", main);
