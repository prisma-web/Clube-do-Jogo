export const BACKUP_PREFIX = "backups/postgres/";
const BACKUP_KEY = /^backups\/postgres\/(\d{4}-\d{2}-\d{2})\/clube-(\d{8}T\d{6}Z)\.dump\.enc$/;
const DAY_MS = 86_400_000;

export function backupKey(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return `${BACKUP_PREFIX}${now.toISOString().slice(0, 10)}/clube-${stamp}.dump.enc`;
}

export function retentionDays(value, fallback = 30) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error("BACKUP_RETENTION_DAYS precisa ser um inteiro entre 1 e 3650.");
  return days;
}

export function expiredBackups(keys, now, days) {
  const backups = keys.flatMap((key) => {
    const match = BACKUP_KEY.exec(key);
    return match ? [{ key, day: match[1], stamp: match[2] }] : [];
  });
  if (!backups.length) return [];
  const newest = backups.reduce((latest, backup) => (backup.stamp > latest.stamp ? backup : latest));
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - days * DAY_MS).toISOString().slice(0, 10);
  return backups.filter((backup) => backup.day < cutoff && backup !== newest).map((backup) => backup.key).sort();
}

export function latestBackup(keys) {
  return keys.filter((key) => BACKUP_KEY.test(key)).sort((a, b) => BACKUP_KEY.exec(a)[2].localeCompare(BACKUP_KEY.exec(b)[2])).at(-1) ?? null;
}

export function backupInstant(key) {
  const stamp = BACKUP_KEY.exec(key)?.[2];
  if (!stamp) throw new Error("Essa chave não é de um backup.");
  return stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
}
