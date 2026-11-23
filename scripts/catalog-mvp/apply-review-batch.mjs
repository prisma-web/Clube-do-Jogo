// Serial post-rollout application. Defaults to a read-only selection report.
import { readFile, writeFile, mkdir, readdir, stat, statfs, open, unlink, rename } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { alreadyApplied, validateReviewBatch } from "./review-apply.mjs";
import { readCohort, inCohort } from "./cohort.mjs";
import { portableDecision, toStoredPath } from "./paths.mjs";

const rawApplicationKey = (decision) => createHash("sha256").update(JSON.stringify(decision)).digest("hex");
/** Machine-independent key: legacy absolute evidence paths hash like their relative form. */
export const reviewApplicationKey = (decision) => rawApplicationKey(portableDecision(decision));
export const legacyReviewApplicationKey = rawApplicationKey;
/** Attempt recorded under the portable key, or under the pre-portable key of an unmigrated state. */
const previousAttempt = (attempts, decision) => attempts[reviewApplicationKey(decision)] || attempts[rawApplicationKey(decision)];

/** records arrive oldest first; a newer stale/invalid review never revives an older one. */
export function selectReviewApplications(records, games, attempts = {}, limit = 1500) {
  const scope = new Map(games.slice(0, limit).map((game) => [game.id, game]));
  const latest = new Map(records.map((record) => [record.decision?.gameId, record]));
  const report = { selected: [], skippedApplied: [], skippedAttempted: [], stale: [], rejected: [] };
  for (const record of latest.values()) {
    const decision = record.decision, game = scope.get(decision?.gameId);
    const item = { gameId: decision?.gameId, source: record.source, key: reviewApplicationKey(decision) };
    if (!game) { report.rejected.push({ ...item, reason: "unknown_or_outside_scope" }); continue; }
    if (alreadyApplied(game, decision)) { report.skippedApplied.push(item); continue; }
    // Failed work is deliberately not retried by restarting this command.
    const previous = previousAttempt(attempts, decision);
    if (previous && previous.status !== "pending") {
      report.skippedAttempted.push({ ...item, previous: previous.status }); continue;
    }
    try {
      const [validated] = validateReviewBatch({ schema: 1, decisions: [decision] }, [game]);
      report.selected.push({ ...item, decision: validated });
    } catch (error) {
      (error.message.includes("stale_") ? report.stale : report.rejected).push({ ...item, reason: error.message });
    }
  }
  return report;
}

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error.code === "ENOENT" && fallback !== undefined) return fallback; throw error; }
}
async function atomicJson(path, value) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2)); await rename(tmp, path);
}
async function loadRecords(reviewDir) {
  const records = [], rejectedFiles = [];
  const files = (await readdir(reviewDir).catch((error) => { if (error.code === "ENOENT") return []; throw error; }))
    .filter((name) => /^decisions-\d+-.*\.json$/.test(name)).sort();
  for (const file of files) {
    const path = join(reviewDir, file);
    try {
      if ((await stat(path)).size > 2_000_000) throw Error("sidecar_exceeds_2mb");
      const payload = await readJson(path);
      if (payload.schema !== 1 || !Array.isArray(payload.decisions) || !payload.decisions.length || payload.decisions.length > 1000 ||
          payload.decisions.some((d) => !d?.gameId) || new Set(payload.decisions.map((d) => d.gameId)).size !== payload.decisions.length)
        throw Error("invalid_or_duplicate_sidecar_decisions");
      records.push(...payload.decisions.map((decision) => ({ decision, source: `review/${file}` })));
    } catch (error) { rejectedFiles.push({ source: path, reason: error.message }); }
  }
  return { records, rejectedFiles };
}
async function workerBusy(dir) {
  for (const name of ["worker.lock", "refine-batch.lock"]) {
    try { await stat(join(dir, name)); return true; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return false;
}
async function acquireLock(path) {
  let lock;
  try { lock = await open(path, "wx"); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(await readFile(path, "utf8"));
    if (!Number.isInteger(pid) || pid < 1) throw Error("invalid_apply_batch_lock");
    try { process.kill(pid, 0); throw Error(`apply_batch_already_running:${pid}`); }
    catch (alive) { if (alive.code !== "ESRCH") throw alive; }
    await unlink(path); lock = await open(path, "wx");
  }
  await lock.writeFile(String(process.pid)); await lock.close();
}
async function headroom(dir) {
  const memory = Number(/^MemAvailable:\s+(\d+)/m.exec(await readFile("/proc/meminfo", "utf8"))?.[1] || 0) * 1024;
  const disk = await statfs(dir);
  if (memory < 1_500_000_000 || disk.bavail * disk.bsize < 1_000_000_000) throw Error("insufficient_local_resources");
}
export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false }, limit: { type: "string", default: "1500" },
    "batch-size": { type: "string", default: "10" },
    "ids-file": { type: "string" },
  } });
  const limit = Number(values.limit), size = Number(values["batch-size"]);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000 || !Number.isInteger(size) || size < 1 || size > 10)
    throw Error("limit_1_to_10000_and_batch_size_1_to_10_required");
  const dir = resolve(values.dir), reviewDir = join(dir, "review"), checkpoint = join(reviewDir, "apply-state.json");
  const { records, rejectedFiles } = await loadRecords(reviewDir);
  const state = await readJson(checkpoint, { schema: 1, attempts: {} });
  const catalog = await readJson(join(dir, "catalog.json"));
  const ids = await readCohort(values["ids-file"], catalog.games);
  const scopedRecords = ids ? records.filter(record => ids.has(record.decision?.gameId)) : records;
  const initial = selectReviewApplications(scopedRecords, inCohort(catalog.games, ids), state.attempts, limit);
  const summary = { dryRun: !values.execute, selected: initial.selected.length, alreadyApplied: initial.skippedApplied.length,
    attemptedPreviously: initial.skippedAttempted.length, stale: initial.stale, rejected: initial.rejected, rejectedFiles };
  console.log(JSON.stringify(summary));
  if (!values.execute || !initial.selected.length) return summary;
  await mkdir(reviewDir, { recursive: true });
  const lockPath = join(reviewDir, "apply-batch.lock");
  await acquireLock(lockPath);
  let stopping = false, child;
  const stop = () => { stopping = true; child?.kill("SIGTERM"); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  try {
    // Never wait or race the rollout. The child also owns the canonical worker lock.
    if (await workerBusy(dir)) throw Error("catalog_worker_busy: finish rollout before applying reviews");
    for (let index = 0; index < initial.selected.length && !stopping; index += size) {
      await headroom(dir);
      if (await workerBusy(dir)) throw Error("catalog_worker_busy: checkpoint retained");
      const current = await readJson(join(dir, "catalog.json"));
      const group = initial.selected.slice(index, index + size);
      const freshIds = await readCohort(values["ids-file"], current.games);
      const fresh = selectReviewApplications(group.map((item) => ({ decision: item.decision, source: item.source })), inCohort(current.games, freshIds), {}, limit);
      const byId = new Map(group.map((item) => [item.gameId, item]));
      for (const rejected of [...fresh.stale, ...fresh.rejected]) {
        const original = byId.get(rejected.gameId);
        state.attempts[original.key] = { status: "rejected", at: new Date().toISOString(), reason: rejected.reason };
      }
      if (!fresh.selected.length) { await atomicJson(checkpoint, state); continue; }
      const batchPath = join(reviewDir, `apply-input-${Date.now()}-${randomUUID()}.json`);
      await writeFile(batchPath, JSON.stringify({ schema: 1, decisions: fresh.selected.map((item) => item.decision) }), { flag: "wx" });
      for (const item of fresh.selected) state.attempts[byId.get(item.gameId).key] = { status: "pending", at: new Date().toISOString(), batchPath: toStoredPath(batchPath, dir) };
      await atomicJson(checkpoint, state);
      const code = await new Promise((accept, reject) => {
        child = spawn(process.execPath, ["--max-old-space-size=256", "scripts/catalog-mvp/build.mjs", "apply-review", "--input", batchPath, "--limit", String(size)],
          { env: { ...process.env, CATALOG_LOCAL_DIR: dir }, stdio: "inherit" });
        child.once("error", reject); child.once("close", accept);
      });
      child = null;
      const after = await readJson(join(dir, "catalog.json")), afterById = new Map(after.games.map((game) => [game.id, game]));
      for (const item of fresh.selected) {
        const game = afterById.get(item.gameId), done = alreadyApplied(game, item.decision);
        state.attempts[byId.get(item.gameId).key] = { status: done ? "completed" : "failed", at: new Date().toISOString(),
          gameId: item.gameId, batchPath: toStoredPath(batchPath, dir), workerExitCode: code, issues: game?.provenance?.llmRefinement?.issues || game?.issues || [] };
      }
      await atomicJson(checkpoint, state);
      if (code !== 0) throw Error(`apply_worker_exit_${code}: checkpoint retained; failed inputs are not retried automatically`);
    }
  } finally {
    process.off("SIGINT", stop); process.off("SIGTERM", stop);
    await unlink(lockPath);
  }
  return { ...summary, checkpoint, stopped: stopping };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
