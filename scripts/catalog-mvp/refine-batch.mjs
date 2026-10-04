// Serial rollout using the existing worker lock. No direct catalog mutation.
import { spawn } from "node:child_process";
import { readFile, writeFile, rename, open, unlink, statfs } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { reviewFingerprint } from "./review.mjs";
import { MEDIA_VERSION } from "./media.mjs";

const load = async (path, fallback) => {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error.code === "ENOENT" && fallback !== undefined) return fallback; throw error; }
};
const needsPass = (game, version) => Number(game.provenance?.mediaRefinement?.version || 0) < version ||
  game.provenance?.mediaRefinement?.issues?.includes("Stopped");
export function planRollout(state, attempts = {}, { targetReady = 0, version = MEDIA_VERSION, refineCount = 20, collectCount = 10, now = Date.now() } = {}) {
  const jobs = new Map(state.jobs.map((j) => [j.id, j])), ready = state.games.filter((g) => g.readiness === "ready").length;
  const populated = state.games.filter((g) => g.image_url || g.description?.trim());
  const refinable = populated.filter((g) => jobs.has(g.id) && needsPass(g, version) &&
    !(attempts[g.id]?.version === version && attempts[g.id].outputFingerprint === reviewFingerprint(g)))
    .sort((a, b) => (jobs.get(b.id).priority || 0) - (jobs.get(a.id).priority || 0));
  const pending = ready < targetReady ? state.jobs.filter((j) => j.status === "queued" ||
    (j.status === "retry" && Date.parse(j.nextAttemptAt || "") <= now)).sort((a, b) => (b.priority || 0) - (a.priority || 0)) : [];
  const failedRefinement = populated.filter((g) => needsPass(g, version) &&
    attempts[g.id]?.version === version && attempts[g.id].outputFingerprint === reviewFingerprint(g)).length;
  return { ready, targetReady, populated: populated.length, refinementPending: refinable.length,
    failedRefinement, collectionPending: pending.length, refine: refinable.slice(0, refineCount).map((g) => g.id),
    collect: pending.slice(0, Math.min(collectCount, Math.max(0, targetReady - ready))).map((j) => j.id),
    deferred: state.jobs.filter((j) => j.status === "retry" && Date.parse(j.nextAttemptAt || "") > now).length };
}

async function guard(dir) {
  const available = Number(/^MemAvailable:\s+(\d+)/m.exec(await readFile("/proc/meminfo", "utf8"))?.[1] || 0) * 1024;
  const disk = await statfs(dir);
  if (available < 1_500_000_000 || disk.bavail * disk.bsize < 1_000_000_000) throw new Error("paused_low_resources: require 1.5GB RAM and 1GB disk headroom");
}
async function ensureWorkerIdle(dir) {
  const pid = await readFile(join(dir, "worker.lock"), "utf8").catch((e) => { if (e.code === "ENOENT") return null; throw e; });
  if (pid !== null) throw new Error(`worker_locked:${pid.trim()}; stop the existing collector between batches before rollout`);
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    "target-ready": { type: "string", default: "0" }, "target-media-version": { type: "string", default: String(MEDIA_VERSION) },
    "refine-count": { type: "string", default: "20" }, "collect-count": { type: "string", default: "10" },
    "max-cycles": { type: "string", default: "1000" }, execute: { type: "boolean", default: false },
  } });
  const targetReady = Number(values["target-ready"]), version = Number(values["target-media-version"]),
    refineCount = Number(values["refine-count"]), collectCount = Number(values["collect-count"]), maxCycles = Number(values["max-cycles"]);
  if (!Number.isInteger(targetReady) || targetReady < 0 || targetReady > 10000 || version !== MEDIA_VERSION ||
    !Number.isInteger(refineCount) || refineCount < 1 || refineCount > 20 || !Number.isInteger(collectCount) || collectCount < 1 || collectCount > 10 ||
    !Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 1000) throw new Error("invalid_rollout_limits_or_media_version");
  const dir = resolve(values.dir), path = join(dir, "catalog.json"), checkpointPath = join(dir, "refine-batch.json");
  const previous = await load(checkpointPath, {});
  const options = { targetReady, version, refineCount, collectCount };
  const initial = planRollout(await load(path), previous.attempts || {}, options);
  if (!values.execute) { console.log(JSON.stringify({ execute: false, ...initial, version, refineCount, collectCount })); return; }
  await ensureWorkerIdle(dir); await guard(dir);
  const lockPath = join(dir, "refine-batch.lock");
  let lock;
  try { lock = await open(lockPath, "wx"); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(await readFile(lockPath, "utf8"));
    if (!Number.isInteger(pid) || pid < 1) throw new Error("invalid_refine_batch_lock");
    try { process.kill(pid, 0); throw new Error(`rollout_already_running:${pid}`); }
    catch (e) { if (e.code !== "ESRCH") throw e; }
    await unlink(lockPath); lock = await open(lockPath, "wx");
  }
  await lock.writeFile(String(process.pid)); await lock.close();
  const report = { schema: 1, id: randomUUID(), startedAt: new Date().toISOString(), status: "running", ...options,
    attempts: previous.attempts || {}, cycles: 0, collectedBatches: 0, refinedThisRun: 0, errors: [], initial };
  const save = async () => {
    const temp = `${checkpointPath}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(report, null, 2)); await rename(temp, checkpointPath);
  };
  let stopping = false, child;
  const stop = () => { stopping = true; child?.kill("SIGTERM"); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  const run = async (command, args) => {
    await guard(dir); await ensureWorkerIdle(dir);
    await new Promise((accept, reject) => {
      child = spawn(process.execPath, ["--max-old-space-size=256", join(dirname(fileURLToPath(import.meta.url)), "build.mjs"), command, ...args],
        { env: { ...process.env, CATALOG_LOCAL_DIR: dir }, stdio: ["ignore", "pipe", "pipe"], shell: false });
      let diagnostic = "";
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes) => { process.stdout.write(bytes); diagnostic = (diagnostic + bytes).slice(-2000); });
      child.on("error", reject); child.on("close", (code) => { child = null; code === 0 || stopping ? accept() : reject(new Error(`worker_failed:${code}:${diagnostic}`)); });
    });
  };
  try {
    await save();
    while (!stopping && report.cycles < maxCycles) {
      report.cycles++;
      let state = await load(path), plan = planRollout(state, report.attempts, options);
      if (!plan.refine.length && !plan.collect.length) break;
      // Collection uses ten-game entity batching; media targets are forced one at a
      // time because build currently only supports one --id. This guarantees no
      // old version-2 network failures are selected again by needsRefinement().
      if (plan.collect.length) {
        await run("collect", ["--limit", String(plan.collect.length)]);
        report.collectedBatches++; await save();
      }
      if (stopping) break;
      state = await load(path); plan = planRollout(state, report.attempts, options);
      for (const id of plan.refine) {
        if (stopping) break;
        const before = await load(path), game = before.games.find((g) => g.id === id), startedAt = new Date().toISOString();
        if (!game || !needsPass(game, version)) continue;
        const inputFingerprint = reviewFingerprint(game);
        await run("refine", ["--id", id, "--limit", "1"]);
        const after = await load(path), result = after.games.find((g) => g.id === id);
        if (stopping) break;
        report.attempts[id] = { version, startedAt, finishedAt: new Date().toISOString(), inputFingerprint,
          outputFingerprint: reviewFingerprint(result), recordedVersion: result.provenance?.mediaRefinement?.version || 0,
          requests: (after.requests || 0) - (before.requests || 0), bytes: (after.bytes || 0) - (before.bytes || 0) };
        report.refinedThisRun++; await save();
      }
      console.log(JSON.stringify({ rollout: true, cycle: report.cycles, refinedThisRun: report.refinedThisRun, ...planRollout(await load(path), report.attempts, options) }));
    }
    report.final = planRollout(await load(path), report.attempts, options);
    report.status = stopping ? "interrupted" : report.final.refinementPending || report.final.failedRefinement || report.final.ready < targetReady ? "partial" : "completed";
  } catch (error) {
    report.errors.push(error.message); report.status = "interrupted"; throw error;
  } finally {
    report.finishedAt = new Date().toISOString(); await save();
    process.off("SIGINT", stop); process.off("SIGTERM", stop);
    await unlink(lockPath);
    console.log(JSON.stringify({ checkpoint: checkpointPath, status: report.status, refinedThisRun: report.refinedThisRun, final: report.final }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
