import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { decryptFile, encryptFile, HEADER_BYTES, MAGIC } from "../../scripts/backup/backup-crypto.mjs";
import { createBackupStore } from "../../scripts/backup/r2.mjs";
import { accessKey, backupInstant, backupKey, BACKUPS, expiredBackups, latestBackup, retentionDays } from "../../scripts/backup/retention.mjs";
import { startFakeS3 } from "./fake-s3.mjs";

const SECRET = "correct horse battery staple, but longer than 32";
const work = await mkdtemp(join(tmpdir(), "cdj-backup-test-"));
after(() => rm(work, { recursive: true, force: true }));

test("an encrypted backup decrypts to the exact bytes and hides them", async () => {
  const plain = join(work, "plain.bin");
  const sealed = join(work, "plain.bin.enc");
  const opened = join(work, "opened.bin");
  const data = Buffer.concat([Buffer.from("PGDMP"), randomBytes(3 * 1024 * 1024 + 17)]);
  await writeFile(plain, data);
  await encryptFile(plain, sealed, SECRET);
  const encrypted = await readFile(sealed);
  assert.deepEqual(encrypted.subarray(0, MAGIC.length), MAGIC);
  assert.equal(encrypted.length, data.length + HEADER_BYTES + 16);
  assert.equal(encrypted.includes(Buffer.from("PGDMP")), false);
  assert.equal((await stat(sealed)).mode & 0o777, 0o600);
  await decryptFile(sealed, opened, SECRET);
  assert.deepEqual(await readFile(opened), data);
});

test("a tampered byte, a wrong key or a foreign file restores nothing", async () => {
  const plain = join(work, "small.bin");
  const sealed = join(work, "small.bin.enc");
  await writeFile(plain, Buffer.from("PGDMP small dump"));
  await encryptFile(plain, sealed, SECRET);
  const original = await readFile(sealed);
  for (const [name, mutate] of [
    ["body", (bytes) => (bytes[HEADER_BYTES + 2] ^= 1)],
    ["tag", (bytes) => (bytes[bytes.length - 1] ^= 1)],
    ["salt", (bytes) => (bytes[MAGIC.length] ^= 1)],
  ]) {
    const copy = Buffer.from(original);
    mutate(copy);
    const tampered = join(work, `tampered-${name}.enc`);
    const out = join(work, `tampered-${name}.out`);
    await writeFile(tampered, copy);
    await assert.rejects(decryptFile(tampered, out, SECRET), /alterado ou a chave está errada/, name);
    await assert.rejects(stat(out), { code: "ENOENT" }, `${name}: no partial output is left behind`);
  }
  await assert.rejects(decryptFile(sealed, join(work, "wrong.out"), `${SECRET}!`), /alterado ou a chave está errada/);
  await writeFile(join(work, "foreign.enc"), Buffer.alloc(80));
  await assert.rejects(decryptFile(join(work, "foreign.enc"), join(work, "foreign.out"), SECRET), /não é um backup/);
  await assert.rejects(encryptFile(plain, join(work, "short.enc"), "short"), /pelo menos 32/);
});

test("a tampered 1 MiB backup leaves an existing destination byte for byte and inode for inode as it was", async () => {
  const dir = join(work, "keep-destination");
  await mkdir(dir);
  const plain = join(work, "mib.bin");
  const sealed = join(work, "mib.bin.enc");
  const data = Buffer.concat([Buffer.from("PGDMP secret rows"), randomBytes(1024 * 1024)]);
  await writeFile(plain, data);
  await encryptFile(plain, sealed, SECRET);
  const tampered = await readFile(sealed);
  tampered[tampered.length - 100] ^= 1;
  await writeFile(sealed, tampered);
  const out = join(dir, "clube.dump");
  const existing = Buffer.from("the previous restore, still needed");
  await writeFile(out, existing, { mode: 0o644 });
  await chmod(out, 0o644);
  const before = await stat(out);
  await assert.rejects(decryptFile(sealed, out, SECRET), /alterado ou a chave está errada/);
  await assert.rejects(decryptFile(sealed, out, `${SECRET}!`), /alterado ou a chave está errada/);
  const after = await stat(out);
  assert.deepEqual(await readFile(out), existing);
  assert.equal(after.ino, before.ino);
  assert.equal(after.mode & 0o777, 0o644);
  assert.deepEqual(await readdir(dir), ["clube.dump"], "no decrypted leftovers beside the destination");
});

test("a verified restore over an existing 0644 file replaces it with a 0600 file", async () => {
  const dir = join(work, "replace-destination");
  await mkdir(dir);
  const plain = join(work, "replace.bin");
  const sealed = join(work, "replace.bin.enc");
  const data = Buffer.concat([Buffer.from("PGDMP"), randomBytes(64 * 1024)]);
  await writeFile(plain, data);
  await encryptFile(plain, sealed, SECRET);
  const out = join(dir, "clube.dump");
  await writeFile(out, "old");
  await chmod(out, 0o644);
  await decryptFile(sealed, out, SECRET);
  assert.deepEqual(await readFile(out), data);
  assert.equal((await stat(out)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dir), ["clube.dump"]);
});

test("backups are named by UTC day and time", () => {
  assert.equal(backupKey(BACKUPS.app, new Date("2026-12-14T04:03:07.123Z")), "backups/postgres/2026-12-14/clube-20261214T040307Z.dump.enc");
  assert.equal(backupKey(BACKUPS.ops, new Date("2026-12-14T04:03:07.123Z")), "backups/ops/2026-12-14/ops-20261214T040307Z.sql.enc");
});

test("the instant of a backup comes from its key", () => {
  assert.equal(backupInstant(BACKUPS.app, "backups/postgres/2026-12-14/clube-20261214T040307Z.dump.enc"), "2026-12-14T04:03:07Z");
  assert.throws(() => backupInstant(BACKUPS.app, "notes/x/y.webp"), /não é de um backup/);
});

test("retention keeps the window and always the newest backup", () => {
  const now = new Date("2026-12-14T04:00:00Z");
  const keys = [
    "backups/postgres/2026-11-13/clube-20261113T040000Z.dump.enc",
    "backups/postgres/2026-11-14/clube-20261114T040000Z.dump.enc",
    "backups/postgres/2026-12-14/clube-20261214T040000Z.dump.enc",
    "backups/postgres/2026-10-01/notes.txt",
    "notes/x/y.webp",
  ];
  keys.push(...keys.slice(0, 3).map(accessKey), "backups/ops/2026-10-01/ops-20261001T040000Z.sql.enc");
  assert.deepEqual(expiredBackups(BACKUPS.app, keys, now, 30), ["backups/postgres/2026-11-13/clube-20261113T040000Z.access.json.enc", "backups/postgres/2026-11-13/clube-20261113T040000Z.dump.enc"]);
  assert.deepEqual(expiredBackups(BACKUPS.app, [keys[0], accessKey(keys[0])], now, 1), [], "the only backup is never pruned");
  assert.equal(latestBackup(BACKUPS.app, keys), "backups/postgres/2026-12-14/clube-20261214T040000Z.dump.enc");
  assert.equal(retentionDays(undefined), 30);
  assert.equal(retentionDays(""), 30);
  assert.equal(retentionDays("7"), 7);
  for (const bad of ["0", "-1", "1.5", "abc", "4000"]) assert.throws(() => retentionDays(bad), /BACKUP_RETENTION_DAYS/);
});

test("the store streams a file up and down and lists past a page", async () => {
  const s3 = await startFakeS3("clubedojogo-private");
  try {
    const store = createBackupStore(s3.config);
    const file = join(work, "upload.bin");
    const data = randomBytes(256 * 1024);
    await writeFile(file, data);
    for (const day of ["01", "02", "03"]) await store.putFile(`backups/postgres/2026-12-${day}/clube-202612${day}T040000Z.dump.enc`, file);
    const put = s3.requests.find((request) => request.method === "PUT");
    assert.match(put.headers["x-amz-content-sha256"], /^[0-9a-f]{64}$/);
    assert.equal(put.headers["cache-control"], "private, no-store");
    const listed = await store.list("backups/postgres/");
    assert.equal(listed.length, 3);
    assert.equal(s3.requests.filter((request) => request.query.includes("list-type=2")).length, 2);
    await store.getFile(listed[0].key, join(work, "download.bin"));
    assert.deepEqual(await readFile(join(work, "download.bin")), data);
    await store.delete(listed[0].key);
    assert.equal((await store.list("backups/postgres/")).length, 2);
  } finally {
    await s3.close();
  }
});
