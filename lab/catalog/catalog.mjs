import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentLab, labEnv } from "../lib/lab.mjs";
import { capture, dockerHolders } from "../lib/ownership.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
const { container, port, url, snapshot } = lab.catalog;
const holders = dockerHolders(port);
if (holders.length !== 1 || holders[0] !== container)
  throw Error(`Port ${port} (catalog database) is held by ${holders.join(", ") || "nothing"}, not ${container}. Run npm run lab:up.`);
console.log(`port ${port} held by ${container}`);
const env = { ...labEnv(lab), CATALOG_DATABASE_URL: url };
const node = (...args) => [process.execPath, ["--experimental-strip-types", ...args]];
const commands = [
  { name: "migrate", run: node("apps/catalog-worker/src/cli.ts", "migrate") },
  { name: "import", run: node("apps/catalog-worker/src/portable-snapshot.ts", "import", snapshot) },
  { name: "worker", run: node("infra/catalog-db/test-worker-local.ts") },
  { name: "portability", run: node("infra/catalog-db/test-portability-local.ts") },
];
const results = [];
for (const { name, run } of commands) {
  console.log(`$ ${name}: ${run[1].slice(1).join(" ")}`);
  const started = Date.now();
  const result = spawnSync(run[0], run[1], { cwd: lab.root, env, stdio: "inherit", timeout: 20 * 60 * 1000 });
  results.push({ name, command: run[1].slice(1).join(" "), exit: result.status, seconds: Math.round((Date.now() - started) / 1000) });
  if (result.status !== 0) break;
}
const query = (sql) => capture("docker", ["exec", container, "psql", "-U", "clube_local", "-d", "catalog", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql]);
const failed = results.find((result) => result.exit !== 0);
const summary = {
  container,
  snapshot,
  commands: results,
  published: failed ? null : Number(query("select count(*) from published_games")),
  leftoverDatabases: failed ? null : query("select datname from pg_database where datname like 'catalog\\_%' escape '\\' order by 1").split("\n").filter(Boolean),
};
mkdirSync(join(evidence, "catalog"), { recursive: true });
writeFileSync(join(evidence, "catalog/summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary));
process.exit(failed ? 1 : 0);
