#!/usr/bin/env node
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { withPgAuth } from "./pg-auth.mjs";
import { createBackupStore } from "./r2.mjs";
import { BACKUP_PREFIX, backupInstant, latestBackup } from "./retention.mjs";

const { values: args } = parseArgs({ options: { key: { type: "string" }, "from-now": { type: "boolean", default: false } } });
const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const branch = `restore-drill-${new Date().toISOString().replace(/[-:]|\.\d{3}/g, "").toLowerCase()}`;
const database = "restore_drill";

function run(label, command, argv, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    child.on("error", (error) => reject(new Error(`${label} não iniciou: ${error.code || "erro"}`)));
    child.on("close", (code) => (code === 0 ? resolve(output.trim()) : reject(new Error(`${label} saiu com ${code}: ${errors.trim().slice(-800)}`))));
  });
}

const neon = (label, ...argv) => run(label, process.env.NEONCTL || "neonctl", [...argv, "--project-id", process.env.NEON_PROJECT_ID]);
const connection = (name) => neon("connection-string", "connection-string", branch, "--database-name", name, "--role-name", "neondb_owner");
const fingerprints = async (url) => new Map((await withPgAuth(url, (dbname, env) =>
  run("psql", "psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-f", here("table-fingerprints.sql"), `--dbname=${dbname}`], env)))
  .split("\n").filter(Boolean).map((line) => {
    const [table, rows, hash] = line.split("|");
    return [table, { rows, hash }];
  }));

async function drill(key) {
  const [source, target] = [await connection("neondb"), await connection(database)];
  if (new URL(target).pathname !== `/${database}`) throw new Error("O destino não é o banco do ensaio.");
  await run("restauração", process.execPath, [here("restore-r2-backup.mjs"), "--key", key], { ...process.env, RESTORE_DB_URL: target });
  const [before, after] = [await fingerprints(source), await fingerprints(target)];
  const tables = [...new Set([...before.keys(), ...after.keys()])].sort();
  const different = tables.filter((table) => before.get(table)?.hash !== after.get(table)?.hash);
  for (const table of tables) console.log(`${different.includes(table) ? "DIFERE" : "igual "}  ${table}  ${before.get(table)?.rows ?? "-"}  ${after.get(table)?.rows ?? "-"}`);
  console.log(`${tables.length - different.length} de ${tables.length} tabelas iguais em linhas e conteúdo.`);
  if (!tables.length || different.length) process.exitCode = 1;
}

async function main() {
  for (const name of ["NEON_API_KEY", "NEON_PROJECT_ID", "BACKUP_ENCRYPTION_KEY"]) if (!process.env[name]) throw new Error(`Defina ${name}.`);
  const config = mediaPrivateConfig(process.env);
  if (!config) throw new Error("Defina MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves do bucket privado.");
  const key = args.key || latestBackup((await createBackupStore(config).list(BACKUP_PREFIX)).map((object) => object.key));
  if (!key) throw new Error("Nenhum backup encontrado.");
  const at = args["from-now"] ? [] : ["--parent", backupInstant(key)];
  console.log(`Backup ${key}; branch descartável ${branch}`);
  const expires = new Date(Date.now() + 86_400_000).toISOString().replace(/\.\d{3}/, "");
  try {
    await neon("branches create", "branches", "create", "--name", branch, ...at, "--expires-at", expires);
    await neon("databases create", "databases", "create", "--name", database, "--owner-name", "neondb_owner", "--branch", branch);
    await drill(key);
  } finally {
    const left = await neon("branches delete", "branches", "delete", branch).then(() => null, (error) => error.message);
    console.log(left ? `ATENÇÃO: não apaguei o branch ${branch} (${left}). Ele expira em ${expires}.` : `Branch ${branch} apagado.`);
  }
}

main().catch((error) => {
  console.error(`Ensaio falhou: ${error.message}`);
  process.exitCode = 1;
});
