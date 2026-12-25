import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mediaPrivateConfig } from "../../apps/web/src/lib/media-config.ts";
import { encryptFile } from "./backup-crypto.mjs";
import { redact } from "./pg-tools.mjs";
import { createBackupStore } from "./r2.mjs";
import { expiredBackups, retentionDays } from "./retention.mjs";

export function requireSettings(...names) {
  for (const name of names) if (!process.env[name]) throw new Error(`Defina ${name}.`);
}

export function privateStore() {
  const config = mediaPrivateConfig(process.env);
  if (!config) throw new Error("Defina MEDIA_S3_ENDPOINT, MEDIA_PRIVATE_BUCKET e as chaves do bucket privado.");
  return createBackupStore(config);
}

export async function inWorkDir(name, body) {
  const work = await mkdtemp(join(tmpdir(), `cdj-${name}-`));
  try {
    return await body(work);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function storeFiles(store, files) {
  const sizes = {};
  for (const { key, path } of files) {
    const plainBytes = (await stat(path)).size;
    const sealed = `${path}.enc`;
    await encryptFile(path, sealed, process.env.BACKUP_ENCRYPTION_KEY);
    await rm(path);
    sizes[key] = { plainBytes, encryptedBytes: await store.putFile(key, sealed) };
  }
  return sizes;
}

export async function prune(store, backups, now) {
  const days = retentionDays(process.env.BACKUP_RETENTION_DAYS);
  const expired = expiredBackups(backups, (await store.list(backups.prefix)).map((object) => object.key), now, days);
  for (const key of expired) await store.delete(key);
  return expired;
}

export function runMain(action, main) {
  main().catch((error) => {
    console.error(`${action}: ${redact(error instanceof Error ? error.message : error)}`);
    process.exitCode = 1;
  });
}
