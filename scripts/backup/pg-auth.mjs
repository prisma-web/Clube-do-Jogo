import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const escapePgpass = (value) => value.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
const pgpassField = (value) => (value ? escapePgpass(value) : "*");

function parseLibpqQuery(search) {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  if (!raw) return { pairs: [], values: new Map() };
  const pairs = [];
  const values = new Map();
  for (const part of raw.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodeURIComponent(eq === -1 ? part : part.slice(0, eq));
    const value = eq === -1 ? "" : decodeURIComponent(part.slice(eq + 1));
    pairs.push({ raw: part, key });
    values.set(key, value);
  }
  return { pairs, values };
}

export function pgCredentials(databaseUrl) {
  const url = new URL(databaseUrl);
  const { pairs, values } = parseLibpqQuery(url.search);
  const password = values.has("password") ? values.get("password") : decodeURIComponent(url.password);
  url.password = "";
  const kept = pairs.filter((pair) => pair.key !== "password").map((pair) => pair.raw);
  url.search = kept.length ? `?${kept.join("&")}` : "";
  if (!password) return { dbname: url.href, password: null, pgpass: null };
  if (/[\r\n]/.test(password)) throw new Error("A senha do banco não pode ter quebra de linha.");
  const overridden = (...names) => names.some((name) => values.has(name));
  const host = overridden("host", "hostaddr") ? "" : url.hostname.replace(/^\[(.*)\]$/, "$1");
  const port = overridden("port") ? "" : url.port;
  const database = overridden("dbname") ? "" : decodeURIComponent(url.pathname.slice(1));
  const user = values.get("user") ?? decodeURIComponent(url.username);
  const pgpass = `${[host, port, database, user].map(pgpassField).join(":")}:${escapePgpass(password)}\n`;
  return { dbname: url.href, password, pgpass };
}

export async function withPgAuth(databaseUrl, run) {
  const { dbname, pgpass } = pgCredentials(databaseUrl);
  const env = { ...process.env };
  delete env.PGPASSWORD;
  delete env.BACKUP_DB_URL;
  delete env.CATALOG_BACKUP_DB_URL;
  delete env.RESTORE_DB_URL;
  if (!pgpass) return run(dbname, env);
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

export function redactConnection(text, databaseUrl) {
  const withoutAddresses = text.replace(/\((?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]*:[0-9a-f:.]+)\)/gi, "(***)");
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    return withoutAddresses;
  }
  const { values } = parseLibpqQuery(url.search);
  const hosts = [url.hostname, values.get("host"), values.get("hostaddr")].filter(Boolean).flatMap((host) => host.split(","));
  const endpoints = hosts.map((host) => host.split(".")[0]);
  const users = [decodeURIComponent(url.username), values.get("user")];
  return [...hosts, ...endpoints, ...endpoints.map((name) => name.replace(/-pooler$/, "")), ...users]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((clean, part) => clean.split(part).join("***"), withoutAddresses);
}

export function serverAddress(databaseUrl) {
  const url = new URL(databaseUrl);
  const { values } = parseLibpqQuery(url.search);
  const host = values.get("host") ?? values.get("hostaddr") ?? url.hostname;
  const port = values.get("port") ?? url.port;
  return port ? `${host}:${port}` : host;
}

export function isPooled(databaseUrl) {
  const url = new URL(databaseUrl);
  const host = parseLibpqQuery(url.search).values.get("host") ?? url.hostname;
  return host.split(".")[0].endsWith("-pooler");
}
