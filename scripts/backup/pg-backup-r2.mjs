#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { accessSummary } from "./access.mjs";
import { identifyCatalog, identifyDatabase } from "./identity.mjs";
import { isPooled } from "./pg-auth.mjs";
import { checkDump, pgTools } from "./pg-tools.mjs";
import { accessKey, backupKey, BACKUPS, retentionDays } from "./retention.mjs";
import { inWorkDir, privateStore, prune, requireSettings, runMain, storeFiles } from "./store-backup.mjs";

const SOURCES = {
  app: { setting: "BACKUP_DB_URL", identify: identifyDatabase },
  catalog: { setting: "CATALOG_BACKUP_DB_URL", identify: identifyCatalog },
};

async function main() {
  const name = process.argv[2] ?? "app";
  const source = SOURCES[name];
  if (!source) throw new Error(`Use um destes: ${Object.keys(SOURCES).join(", ")}.`);
  requireSettings(source.setting, "BACKUP_ENCRYPTION_KEY");
  retentionDays(process.env.BACKUP_RETENTION_DAYS);
  const store = privateStore();
  const databaseUrl = process.env[source.setting];
  const pg = pgTools(databaseUrl);
  const database = { ...(await source.identify(pg.query)), pooled: isPooled(databaseUrl) };
  const now = new Date();
  const key = backupKey(BACKUPS[name], now);
  await inWorkDir("backup", async (work) => {
    const dump = join(work, "clube.dump");
    await pg.dump(dump);
    await checkDump(dump);
    const sizes = await storeFiles(store, [{ key, path: dump }]);
    const access = await (async () => {
      const snapshot = await pg.access();
      const path = join(work, "access.json");
      await writeFile(path, JSON.stringify(snapshot), { mode: 0o600 });
      Object.assign(sizes, await storeFiles(store, [{ key: accessKey(key), path }]));
      return snapshot;
    })().catch((error) => ({ error }));
    const complete = database.inStep && !access.error;
    const pruned = complete ? await prune(store, BACKUPS[name], now) : [];
    console.log(JSON.stringify({ source: name, database, key, sizes, access: access.error ? null : accessSummary(access), retentionDays: retentionDays(process.env.BACKUP_RETENTION_DAYS), pruned }, null, 2));
    if (access.error) throw new Error(`O dump foi salvo sem o retrato das permissões e nenhum backup antigo foi apagado: ${access.error.message}`);
    if (!database.inStep) {
      throw new Error(`O dump foi salvo e nenhum backup antigo foi apagado, mas o histórico não bate com o repositório (faltam no banco: ${database.pending.join(", ") || "nenhuma"}; só no banco: ${database.unknown.join(", ") || "nenhuma"}). Ou uma migração não foi aplicada, ou BACKUP_DB_URL não é o banco que o CI migra.`);
    }
  });
}

runMain("Backup falhou", main);
