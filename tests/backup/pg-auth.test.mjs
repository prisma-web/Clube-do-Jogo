import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import test from "node:test";
import { pgCredentials, pgPassword, withPgAuth } from "../../scripts/backup/pg-auth.mjs";

test("the password leaves the URL and becomes one escaped pgpass line", () => {
  const { dbname, password, pgpass } = pgCredentials("postgresql://backup.role:p%40ss%3Aw%5Cord@db.example.com:6543/clube?sslmode=require");
  assert.equal(dbname, "postgresql://backup.role@db.example.com:6543/clube?sslmode=require");
  assert.equal(password, "p@ss:w\\ord");
  assert.equal(pgpass, "db.example.com:6543:clube:backup.role:p@ss\\:w\\\\ord\n");
});

test("omitted port, database and user, IPv6 hosts and query overrides fall back to wildcards", () => {
  assert.equal(pgCredentials("postgres://u:pw@[::1]/x").pgpass, "\\:\\:1:*:x:u:pw\n");
  assert.equal(pgCredentials("postgresql://:pw@h/").pgpass, "h:*:*:*:pw\n");
  assert.equal(pgCredentials("postgresql://u:pw@localhost:5432/db?host=%2Ftmp%2Fsock").pgpass, "*:5432:db:u:pw\n");
  assert.equal(pgCredentials("postgresql://h/db?user=me&dbname=other&port=7&password=s3cret").pgpass, "h:*:*:me:s3cret\n");
  assert.equal(pgCredentials("postgresql://h/db?user=me&password=s3cret").dbname, "postgresql://h/db?user=me");
});

test("a query password keeps literal plus signs like libpq and leaves other params intact", () => {
  const literal = pgCredentials("postgresql://u@h:5432/db?sslmode=require&password=a+b%2Bc&application_name=clube+backup");
  assert.equal(literal.password, "a+b+c");
  assert.equal(literal.dbname, "postgresql://u@h:5432/db?sslmode=require&application_name=clube+backup");
  assert.equal(literal.pgpass, "h:5432:db:u:a+b+c\n");
});

test("a URL without a password still strips PGPASSWORD and backup URLs from the child environment", async () => {
  assert.deepEqual(pgCredentials("postgresql://u@h:5432/db"), { dbname: "postgresql://u@h:5432/db", password: null, pgpass: null });
  assert.equal(pgPassword(undefined), null);
  assert.equal(pgPassword("not a url"), null);
  assert.throws(() => pgCredentials("postgresql://u:a%0Ab@h/db"), /quebra de linha/);
  process.env.PGPASSWORD = "inherited-secret";
  process.env.BACKUP_DB_URL = "postgresql://u:secret@h/db";
  process.env.RESTORE_DB_URL = "postgresql://u:secret@h/db";
  try {
    const seen = await withPgAuth("postgresql://u@h/db", async (dbname, env) => ({
      dbname,
      file: env.PGPASSFILE,
      hasPgPassword: "PGPASSWORD" in env,
      hasBackupUrl: "BACKUP_DB_URL" in env,
      hasRestoreUrl: "RESTORE_DB_URL" in env,
    }));
    assert.deepEqual(seen, {
      dbname: "postgresql://u@h/db",
      file: process.env.PGPASSFILE,
      hasPgPassword: false,
      hasBackupUrl: false,
      hasRestoreUrl: false,
    });
  } finally {
    delete process.env.PGPASSWORD;
    delete process.env.BACKUP_DB_URL;
    delete process.env.RESTORE_DB_URL;
  }
});

test("the pgpass file is 0600 in a 0700 folder, replaces PGPASSWORD and is gone afterwards", async () => {
  process.env.PGPASSWORD = "inherited";
  try {
    let file;
    const result = await withPgAuth("postgresql://u:secret@h/db", async (dbname, env) => {
      file = env.PGPASSFILE;
      assert.equal(dbname.includes("secret"), false);
      assert.equal("PGPASSWORD" in env, false);
      assert.equal((await stat(file)).mode & 0o777, 0o600);
      assert.equal((await stat(dirname(file))).mode & 0o777, 0o700);
      assert.equal(await readFile(file, "utf8"), "h:*:db:u:secret\n");
      return "ran";
    });
    assert.equal(result, "ran");
    await assert.rejects(stat(dirname(file)), { code: "ENOENT" });
    await assert.rejects(withPgAuth("postgresql://u:secret@h/db", async (_, env) => {
      file = env.PGPASSFILE;
      throw new Error("pg_dump failed");
    }), /pg_dump failed/);
    await assert.rejects(stat(dirname(file)), { code: "ENOENT" });
  } finally {
    delete process.env.PGPASSWORD;
  }
});
