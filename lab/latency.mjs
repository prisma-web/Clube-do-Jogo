import { writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { apiRoutes } from "../packages/data/src/api-contracts.ts";
import { LATENCY, latencyStats } from "./audit/gates.mjs";
import { accessToken, createAccount, supabaseKeys } from "./lib/accounts.mjs";
import { currentLab, webUrl } from "./lib/lab.mjs";
import { assertOwnStack } from "./lib/ownership.mjs";
import { COOLDOWN, settled, throttleCounts, throttledBetween } from "./lib/thermal.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const keys = supabaseKeys(lab);
const account = await createAccount(keys, runId, "latencia");
const token = await accessToken(keys, account.email);
const route = apiRoutes.accountExport;
const url = `${webUrl(lab)}${route.path}`;

async function sample() {
  const started = performance.now();
  const response = await fetch(url, { method: route.method, headers: { authorization: `Bearer ${token}` } });
  await response.arrayBuffer();
  const elapsed = performance.now() - started;
  if (response.status !== 200) throw Error(`${route.method} ${route.path} answered ${response.status}`);
  return Math.round(elapsed * 1000) / 1000;
}

async function attempt() {
  const cooldown = { ...COOLDOWN, waitedMs: await settled() };
  const thermalThrottle = { before: throttleCounts() };
  const before = loadavg();
  const warmup = [];
  for (let i = 0; i < LATENCY.warmup; i++) warmup.push(await sample());
  const samples = [];
  for (let i = 0; i < LATENCY.count; i++) samples.push(await sample());
  const after = loadavg();
  thermalThrottle.after = throttleCounts();
  return { cooldown, thermalThrottle, before, after, warmup, samples };
}

const discardedAttempts = [];
let measured = await attempt();
while (throttledBetween(measured.thermalThrottle.before, measured.thermalThrottle.after)) {
  discardedAttempts.push(measured.thermalThrottle);
  console.log(`Attempt ${discardedAttempts.length} was throttled: ${JSON.stringify(measured.thermalThrottle)}`);
  if (discardedAttempts.length === LATENCY.attempts)
    throw Error(`The machine throttled during each of ${LATENCY.attempts} attempts. Measure when it is cooler.`);
  measured = await attempt();
}
const { cooldown, thermalThrottle, before, after, warmup, samples } = measured;
const result = {
  route: "accountExport",
  method: route.method,
  path: route.path,
  signedIn: true,
  unit: LATENCY.unit,
  count: samples.length,
  warmup: warmup.length,
  warmupSamples: warmup,
  samples,
  stats: latencyStats(samples),
  sequential: true,
  loadAverage: { before, after },
  cores: cpus().length,
  cooldown,
  discardedAttempts,
  thermalThrottle,
  throttled: throttledBetween(thermalThrottle.before, thermalThrottle.after),
  target: "next dev on the lab stack, not a production build: these numbers measure the lab, not the product",
  measuredAt: new Date().toISOString(),
};
writeFileSync(join(evidence, "latency.json"), JSON.stringify(result, null, 2) + "\n");
console.log(
  JSON.stringify({ stats: result.stats, loadAverage: result.loadAverage, cores: result.cores, thermalThrottle, throttled: result.throttled }),
);
