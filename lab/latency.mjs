import { writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { apiRoutes } from "../packages/data/src/api-contracts.ts";
import { LATENCY, latencyStats } from "./audit/gates.mjs";
import { accessToken, createAccount, supabaseKeys } from "./lib/accounts.mjs";
import { currentLab, webUrl } from "./lib/lab.mjs";
import { assertOwnStack } from "./lib/ownership.mjs";
import { measureBatches } from "./lib/thermal.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const keys = supabaseKeys(lab);
const route = apiRoutes.accountExport;
const url = `${webUrl(lab)}${route.path}`;

async function sample(token) {
  const started = performance.now();
  const response = await fetch(url, { method: route.method, headers: { authorization: `Bearer ${token}` } });
  await response.arrayBuffer();
  const elapsed = performance.now() - started;
  if (response.status !== 200) throw Error(`${route.method} ${route.path} answered ${response.status}`);
  return Math.round(elapsed * 1000) / 1000;
}

let accounts = 0;
async function attempt() {
  const account = await createAccount(keys, runId, `latencia${++accounts}`);
  const token = await accessToken(keys, account.email);
  const before = loadavg();
  const warmupSamples = [];
  for (let i = 0; i < LATENCY.warmup / LATENCY.batches; i++) warmupSamples.push(await sample(token));
  const samples = [];
  for (let i = 0; i < LATENCY.count / LATENCY.batches; i++) samples.push(await sample(token));
  return { samples, warmupSamples, loadAverage: { before, after: loadavg() } };
}

const measured = await measureBatches(attempt, LATENCY);
const result = {
  route: "accountExport",
  method: route.method,
  path: route.path,
  signedIn: true,
  unit: LATENCY.unit,
  ...measured,
  stats: latencyStats(measured.samples),
  sequential: true,
  cores: cpus().length,
  target: "next dev on the lab stack, not a production build: these numbers measure the lab, not the product",
  measuredAt: new Date().toISOString(),
};
writeFileSync(join(evidence, "latency.json"), JSON.stringify(result, null, 2) + "\n");
console.log(
  JSON.stringify({ stats: result.stats, loadAverage: result.loadAverage, cores: result.cores, thermalThrottle: result.batches.map((batch) => batch.thermalThrottle), throttled: result.throttled }),
);
