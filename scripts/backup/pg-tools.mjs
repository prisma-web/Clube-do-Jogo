import { spawn } from "node:child_process";
import { pgPassword, redactConnection, withPgAuth } from "./pg-auth.mjs";
import { accessQuery, parseAccess } from "./access.mjs";

const SECRET_NAMES = ["BACKUP_DB_URL", "CATALOG_BACKUP_DB_URL", "RESTORE_DB_URL", "BACKUP_ENCRYPTION_KEY", "MEDIA_S3_SECRET_ACCESS_KEY", "MEDIA_PRIVATE_SECRET_ACCESS_KEY", "OPS_DB_BACKUP_TOKEN"];

export function redact(text) {
  const values = SECRET_NAMES.map((name) => process.env[name]).filter(Boolean);
  const secrets = [...values, ...values.map(pgPassword)].filter(Boolean).sort((a, b) => b.length - a.length);
  const clean = secrets.reduce((result, secret) => result.split(secret).join("***"), String(text));
  return values.filter((value) => /^postgres(ql)?:/.test(value)).reduce(redactConnection, clean);
}

function run(tool, binary, args, { env = process.env, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary || tool, args, { env, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
    child.on("error", (error) => reject(new Error(`${tool} não iniciou: ${error.code || "erro"}`)));
    child.on("close", (code) => (code === 0 ? resolve(output.trim()) : reject(new Error(`${tool} saiu com ${code}: ${redact(errors).trim().slice(-500)}`))));
  });
}

const PSQL_ARGS = ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];

export function pgTools(databaseUrl) {
  const connect = (tool, binary, args, options) =>
    withPgAuth(databaseUrl, (dbname, env) => run(tool, binary, [...args, `--dbname=${dbname}`], { ...options, env }));
  const psql = (args, options) => connect("psql", process.env.PSQL, [...PSQL_ARGS, ...args], options);
  return {
    query: (sql) => psql(["-c", sql]),
    dump: (output) => connect("pg_dump", process.env.PG_DUMP, ["--format=custom", "--no-owner", "--no-acl", "--file", output]),
    restore: (dump) => connect("pg_restore", process.env.PG_RESTORE, ["--no-owner", "--no-acl", "--exit-on-error", dump]),
    async access() {
      return parseAccess(await psql(["-f", "-"], { input: `BEGIN READ ONLY;\n${await accessQuery()}\nROLLBACK;\n` }));
    },
    async changeAccess(statements, { commit }) {
      const input = `BEGIN;\nSET LOCAL client_min_messages = error;\n${statements.join("\n")}\n${await accessQuery()}\n${commit ? "COMMIT" : "ROLLBACK"};\n`;
      return parseAccess(await psql(["-f", "-"], { input }));
    },
  };
}

export const checkDump = (dump) => run("pg_restore", process.env.PG_RESTORE, ["--file=/dev/null", dump], { env: { PATH: process.env.PATH } });
