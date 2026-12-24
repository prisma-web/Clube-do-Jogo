import { readdir, readFile } from "node:fs/promises";
import { compareHistory } from "./identity.mjs";

const WRANGLER_CONFIG = new URL("../../apps/cf-api/wrangler.jsonc", import.meta.url);
const MIGRATIONS_DIR = new URL("../../apps/cf-api/migrations/ops/", import.meta.url);
const SCHEMA_SQL = "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY type <> 'table', rowid";
const ident = (name) => `"${name.replaceAll('"', '""')}"`;

export async function opsDatabaseName() {
  const { d1_databases: databases } = JSON.parse(await readFile(WRANGLER_CONFIG, "utf8"));
  return databases.find((database) => database.binding === "OPS_DB").database_name;
}

export function cloudflareAccount(env) {
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim() || new URL(env.MEDIA_S3_ENDPOINT).hostname.split(".")[0];
  if (!/^[0-9a-f]{32}$/.test(account)) throw new Error("Defina CLOUDFLARE_ACCOUNT_ID: o MEDIA_S3_ENDPOINT não traz o id da conta.");
  return account;
}

export async function connectD1({ account, token, name, api = "https://api.cloudflare.com/client/v4", fetch: fetcher = fetch }) {
  async function call(path, init) {
    const response = await fetcher(`${api}/accounts/${account}/d1/database${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(120_000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.success) throw new Error(`Cloudflare D1: HTTP ${response.status}${body?.errors?.[0]?.code ? ` código ${body.errors[0].code}` : ""}`);
    return body.result;
  }
  const matches = (await call(`?name=${encodeURIComponent(name)}`)).filter((database) => database.name === name);
  if (matches.length !== 1) throw new Error(`A conta tem ${matches.length} bancos D1 chamados ${name}; era para ter 1. Nada foi copiado.`);
  return async (statements) => {
    const results = await call(`/${matches[0].uuid}/query`, { method: "POST", body: JSON.stringify({ sql: statements.join(";\n") }) });
    if (results.length !== statements.length || results.some((result) => result.success === false)) throw new Error("O D1 respondeu menos consultas do que foram pedidas.");
    return results.map((result) => result.results);
  };
}

export async function copyD1(batch) {
  const [schema] = await batch([SCHEMA_SQL]);
  const tables = schema.filter((object) => object.type === "table").map((object) => object.name);
  for (const table of ["auth_identities", "d1_migrations"]) if (!tables.includes(table)) throw new Error(`O D1 não tem a tabela ${table}, então não é o OPS_DB. Nada foi copiado.`);
  const columns = await batch(tables.map((table) => `SELECT name FROM pragma_table_info('${table.replaceAll("'", "''")}') ORDER BY cid`));
  const results = await batch([
    SCHEMA_SQL,
    ...tables.flatMap((table, index) => [
      `SELECT count(*) AS total FROM ${ident(table)}`,
      `SELECT ${columns[index].map(({ name }, position) => `quote(${ident(name)}) AS c${position}`).join(", ")} FROM ${ident(table)} ORDER BY rowid`,
    ]),
  ]);
  if (JSON.stringify(results[0]) !== JSON.stringify(schema)) throw new Error("O schema do D1 mudou durante a cópia. Rode de novo.");
  const rows = {};
  const lines = ["PRAGMA defer_foreign_keys = TRUE;", ...schema.filter((object) => object.type === "table").map((object) => `${object.sql};`)];
  tables.forEach((table, index) => {
    const [[{ total }], values] = results.slice(1 + index * 2, 3 + index * 2);
    if (values.length !== total) throw new Error(`A cópia de ${table} veio cortada: ${values.length} de ${total} linhas.`);
    rows[table] = total;
    const names = columns[index].map(({ name }) => ident(name)).join(", ");
    for (const row of values) lines.push(`INSERT INTO ${ident(table)} (${names}) VALUES (${columns[index].map((_, position) => row[`c${position}`]).join(", ")});`);
  });
  if (!rows.auth_identities) throw new Error("auth_identities está vazia, então a cópia não serve para restaurar os logins.");
  lines.push(...schema.filter((object) => object.type !== "table").map((object) => `${object.sql};`));
  const applied = results[1 + tables.indexOf("d1_migrations") * 2 + 1];
  const nameColumn = columns[tables.indexOf("d1_migrations")].findIndex(({ name }) => name === "name");
  const recorded = applied.map((row) => row[`c${nameColumn}`].slice(1, -1));
  const repo = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql"));
  return { sql: `${lines.join("\n")}\n`, rows, history: compareHistory(repo, recorded) };
}
