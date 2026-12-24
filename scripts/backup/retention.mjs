const DAY_MS = 86_400_000;

function series(folder, name, extension) {
  const prefix = `backups/${folder}/`;
  return { prefix, name, extension, pattern: new RegExp(`^${prefix}(\\d{4}-\\d{2}-\\d{2})/${name}-(\\d{8}T\\d{6}Z)\\.(${extension}|access\\.json)\\.enc$`) };
}

export const BACKUPS = {
  app: series("postgres", "clube", "dump"),
  catalog: series("catalog", "catalog", "dump"),
  ops: series("ops", "ops", "sql"),
};

function parse(backups, keys) {
  return keys.flatMap((key) => {
    const match = backups.pattern.exec(key);
    return match ? [{ key, day: match[1], stamp: match[2], data: match[3] === backups.extension }] : [];
  });
}

export function backupKey(backups, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return `${backups.prefix}${now.toISOString().slice(0, 10)}/${backups.name}-${stamp}.${backups.extension}.enc`;
}

export const accessKey = (key) => key.replace(/\.dump\.enc$/, ".access.json.enc");

export function retentionDays(value, fallback = 30) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error("BACKUP_RETENTION_DAYS precisa ser um inteiro entre 1 e 3650.");
  return days;
}

export function latestBackup(backups, keys) {
  return parse(backups, keys).filter((file) => file.data).sort((a, b) => a.stamp.localeCompare(b.stamp)).at(-1)?.key ?? null;
}

export function expiredBackups(backups, keys, now, days) {
  const files = parse(backups, keys);
  const newest = files.find((file) => file.key === latestBackup(backups, keys));
  if (!newest) return [];
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - days * DAY_MS).toISOString().slice(0, 10);
  return files.filter((file) => file.day < cutoff && file.stamp !== newest.stamp).map((file) => file.key).sort();
}

export function backupInstant(backups, key) {
  const [file] = parse(backups, [key]);
  if (!file) throw new Error("Essa chave não é de um backup.");
  return file.stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
}
