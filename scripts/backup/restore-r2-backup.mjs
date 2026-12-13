#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { decryptFile } from "./backup-crypto.mjs";
import { pgPassword, withPgAuth } from "./pg-auth.mjs";
import { createBackupStore } from "./r2.mjs";
import { BACKUP_PREFIX, latestBackup } from "./retention.mjs";

const { values: args } = parseArgs({
  options: {
    key: { type: "string" },
    latest: { type: "boolean", default: false },
    file: { type: "string" },
    out: { type: "string" },
    list: { type: "boolean", default: false },
  },
});

const secrets = [process.env.RESTORE_DB_URL, pgPassword(process.env.RESTORE_DB_URL), process.env.BACKUP_ENCRYPTION_KEY, process.env.MEDIA_S3_SECRET_ACCESS_KEY, process.env.MEDIA_PRIVATE_SECRET_ACCESS_KEY].filter(Boolean);
const redact = (text) => secrets.reduce((clean, secret) => clean.split(secret).join("***"), String(text));

function restore(databaseUrl, dumpFile) {
  return withPgAuth(databaseUrl, (dbname, env) => new Promise((done, reject) => {
    const child = spawn(process.env.PG_RESTORE || "pg_restore", ["--no-owner", "--no-acl", "--exit-on-error", `--dbname=${dbname}`, dumpFile], { env, stdio: ["ignore", "inherit", "pipe"] });
    let errors = "";
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    child.on("error", (error) => reject(new Error(`pg_restore não iniciou: ${error.code || "erro"}`)));
    child.on("close", (code) => (code === 0 ? done() : reject(new Error(`pg_restore saiu com ${code}: ${redact(errors).trim().slice(-500)}`))));
  }));
}

async function main() {
  const secret = process.env.BACKUP_ENCRYPTION_KEY;
  const needsStore = args.list || args.latest || args.key;
  const config = needsStore ? mediaPrivateConfig(process.env) : null;
  if (needsStore && !config) throw new Error("Defina MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves do bucket privado.");
  const store = config ? createBackupStore(config) : null;
  if (args.list) {
    for (const object of await store.list(BACKUP_PREFIX)) console.log(`${object.key}\t${object.size}`);
    return;
  }
  if (!secret) throw new Error("Defina BACKUP_ENCRYPTION_KEY.");
  if (!args.file && !args.key && !args.latest) throw new Error("Use --file <arquivo.enc>, --key <chave> ou --latest.");
  const work = await mkdtemp(join(tmpdir(), "cdj-restore-"));
  try {
    const sealed = args.file ? resolve(args.file) : join(work, "backup.dump.enc");
    if (!args.file) {
      const key = args.key || latestBackup((await store.list(BACKUP_PREFIX)).map((object) => object.key));
      if (!key) throw new Error("Nenhum backup encontrado.");
      console.error(`Baixando ${key}`);
      await store.getFile(key, sealed);
    }
    const out = args.out ? resolve(args.out) : join(work, "clube.dump");
    await decryptFile(sealed, out, secret);
    console.error(`Backup conferido e decifrado em ${out}`);
    if (process.env.RESTORE_DB_URL) {
      await restore(process.env.RESTORE_DB_URL, out);
      console.error("pg_restore concluído.");
    } else if (!args.out) {
      console.error("Sem RESTORE_DB_URL nem --out: nada a restaurar.");
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Restauração falhou: ${redact(error instanceof Error ? error.message : error)}`);
  process.exitCode = 1;
});
