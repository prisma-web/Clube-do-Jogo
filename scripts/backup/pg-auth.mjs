import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const escapePgpass = (value) => value.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
const pgpassField = (value) => (value ? escapePgpass(value) : "*");

export function pgCredentials(databaseUrl) {
  const url = new URL(databaseUrl);
  const query = url.searchParams;
  const password = query.get("password") ?? decodeURIComponent(url.password);
  url.password = "";
  if (query.has("password")) query.delete("password");
  if (!password) return { dbname: url.href, password: null, pgpass: null };
  if (/[\r\n]/.test(password)) throw new Error("A senha do banco não pode ter quebra de linha.");
  const overridden = (...names) => names.some((name) => query.has(name));
  const host = overridden("host", "hostaddr") ? "" : url.hostname.replace(/^\[(.*)\]$/, "$1");
  const port = overridden("port") ? "" : url.port;
  const database = overridden("dbname") ? "" : decodeURIComponent(url.pathname.slice(1));
  const user = query.get("user") ?? decodeURIComponent(url.username);
  const pgpass = `${[host, port, database, user].map(pgpassField).join(":")}:${escapePgpass(password)}\n`;
  return { dbname: url.href, password, pgpass };
}

export async function withPgAuth(databaseUrl, run) {
  const { dbname, pgpass } = pgCredentials(databaseUrl);
  if (!pgpass) return run(dbname, process.env);
  const env = { ...process.env };
  delete env.PGPASSWORD;
  const dir = await mkdtemp(join(tmpdir(), "cdj-pgpass-"));
  try {
    const file = join(dir, "pgpass");
    await writeFile(file, pgpass, { mode: 0o600, flag: "wx" });
    return await run(dbname, { ...env, PGPASSFILE: file });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function pgPassword(databaseUrl) {
  try {
    return databaseUrl ? pgCredentials(databaseUrl).password : null;
  } catch {
    return null;
  }
}
