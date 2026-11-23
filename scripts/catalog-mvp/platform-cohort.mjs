// Closed cohort: serial collect → V3 → visual LLM review → validated apply.
import { readFile, writeFile, mkdir, rename, open, unlink, statfs, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { readCohort, inCohort } from "./cohort.mjs";
import { MEDIA_VERSION } from "./media.mjs";
import { pendingReviewGames, readReviewRecords } from "./review.mjs";
import { DEFAULT_PROVIDER, providerConfig } from "./llm-providers.mjs";
import { toStoredPath } from "./paths.mjs";

const json = async (path, fallback) => readFile(path, "utf8").then(JSON.parse).catch(error => {
  if (error.code === "ENOENT" && fallback !== undefined) return fallback;
  throw error;
});
const atomic = async (path, value) => {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2)); await rename(tmp, path);
};
export function executionPolicy(values, now = Date.now()) {
  const deadline = values["stop-at"] ? Date.parse(values["stop-at"]) : null;
  if (deadline !== null && (!Number.isFinite(deadline) || deadline - now > 2_147_483_647))
    throw Error("invalid_stop_at: use an ISO date within 24 days");
  return { noLlm: Boolean(values["no-llm"]), deadline, expired: deadline !== null && deadline <= now };
}
export function cohortPlan(catalog, ids, attempts = {}, now = Date.now()) {
  const games = inCohort(catalog.games, ids), jobs = new Map(catalog.jobs.map(job => [job.id, job]));
  const populated = game => Boolean(game.image_url || game.description?.trim());
  return {
    total: games.length, ready: games.filter(g => g.readiness === "ready").length,
    v3: games.filter(g => g.provenance?.mediaRefinement?.version >= MEDIA_VERSION).length,
    collect: games.filter(g => {
      const job = jobs.get(g.id);
      return !populated(g) && (job?.status === "queued" || (job?.status === "retry" && Date.parse(job.nextAttemptAt || "") <= now));
    }).map(g => g.id),
    refine: games.filter(g => populated(g) &&
      (g.provenance?.mediaRefinement?.version < MEDIA_VERSION || !g.provenance?.mediaRefinement || g.provenance.mediaRefinement.issues?.includes("Stopped")) &&
      !attempts[g.id]?.refined).map(g => g.id),
    empty: games.filter(g => !populated(g)).map(g => g.id),
  };
}
async function guard(dir) {
  const ram = Number(/^MemAvailable:\s+(\d+)/m.exec(await readFile("/proc/meminfo", "utf8"))?.[1] || 0) * 1024;
  const disk = await statfs(dir);
  if (ram < 1_500_000_000 || disk.bavail * disk.bsize < 1_000_000_000) throw Error("paused_low_resources");
}
async function idle(dir) {
  for (const file of ["worker.lock", "refine-batch.lock", "review/batch.lock", "review/apply-batch.lock"]) {
    try { await stat(join(dir, file)); throw Error(`existing_executor_lock:${file}`); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
}
export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: { dir: { type: "string", default: ".local/catalog-mvp" },
    prepare: { type: "boolean" }, execute: { type: "boolean" },
    "no-llm": { type: "boolean" }, "stop-at": { type: "string" },
    provider: { type: "string", default: process.env.CATALOG_LLM_PROVIDER || DEFAULT_PROVIDER },
    model: { type: "string", default: process.env.CATALOG_MODEL }, effort: { type: "string", default: "high" } } });
  const policy = executionPolicy(values);
  if (policy.expired) { console.log(JSON.stringify({ status: "deadline_reached", stopAt: values["stop-at"] })); return; }
  const dir = resolve(values.dir), manifest = join(dir, "platform-cohort-649.json"), checkpoint = join(dir, "platform-cohort-state.json");
  if (values.prepare) {
    const coverage = await json(join(dir, "platform-coverage.json"));
    const entries = [...new Map(coverage.platforms.flatMap(p => p.entries.filter(e => e.status === "index-only")).map(e => [e.id, { id: e.id, qid: e.qid }])).values()];
    if (entries.length !== 649) throw Error("expected_original_649_admissions; preserve original coverage report");
    await mkdir(dir, { recursive: true });
    await writeFile(manifest, JSON.stringify({ schema: 1, createdAt: new Date().toISOString(), source: toStoredPath(coverage.backup, dir),
      games: entries }, null, 2), { flag: "wx" });
  }
  const initial = await json(join(dir, "catalog.json")), ids = await readCohort(manifest, initial.games);
  const previous = await json(checkpoint, { attempts: {} });
  if (!values.execute) { console.log(JSON.stringify({ execute: false, ...cohortPlan(initial, ids, previous.attempts) })); return; }
  await guard(dir); await idle(dir);
  const lockPath = join(dir, "platform-cohort.lock");
  let lock;
  try { lock = await open(lockPath, "wx"); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(await readFile(lockPath, "utf8"));
    if (!Number.isInteger(pid) || pid < 1) throw Error("invalid_cohort_lock");
    try { process.kill(pid, 0); throw Error("cohort_already_running"); }
    catch (e) { if (e.code !== "ESRCH") throw e; }
    await unlink(lockPath); lock = await open(lockPath, "wx");
  }
  await lock.writeFile(String(process.pid)); await lock.close();
  const llm = policy.noLlm ? null : providerConfig({ provider: values.provider, model: values.model, effort: values.effort });
  const state = { schema: 1, startedAt: new Date().toISOString(), status: "running", manifest: toStoredPath(manifest, dir),
    provider: llm ? values.provider : null, model: llm?.model ?? null, effort: llm?.effort ?? null,
    noLlm: policy.noLlm, stopAt: values["stop-at"] || null, attempts: previous.attempts || {}, errors: [], cycles: 0 };
  let stopping = false, child;
  const stop = () => { stopping = true; child?.kill("SIGTERM"); };
  process.once("SIGTERM", stop); process.once("SIGINT", stop);
  const deadlineTimer = policy.deadline === null ? null : setTimeout(() => {
    state.stopReason = "deadline_reached"; stop();
  }, Math.max(0, policy.deadline - Date.now()));
  const save = async () => { state.updatedAt = new Date().toISOString(); await atomic(checkpoint, state); };
  const run = async (script, argv) => {
    if (policy.deadline !== null && Date.now() >= policy.deadline) { state.stopReason = "deadline_reached"; stop(); }
    if (stopping) return;
    if (policy.noLlm && script !== "build") throw Error("llm_disabled_for_this_execution");
    await guard(dir); await idle(dir);
    state.phase = script; await save();
    await new Promise((accept, reject) => {
      child = spawn(process.execPath, ["--max-old-space-size=256", `scripts/catalog-mvp/${script}.mjs`, ...argv],
        { stdio: "inherit", env: { ...process.env, CATALOG_LOCAL_DIR: dir } });
      child.once("error", reject);
      child.once("close", code => { child = null; code === 0 || stopping ? accept() : reject(Error(`${script}_exit_${code}`)); });
    });
  };
  const review = async () => {
    if (policy.noLlm) return;
    await run("review-batch", ["--dir", dir, "--limit", "10000", "--ids-file", manifest, "--target-media-version", "3",
      "--concurrency", "1", "--provider", state.provider, "--model", state.model, "--effort", state.effort, "--execute"]);
    await run("apply-review-batch", ["--dir", dir, "--limit", "10000", "--ids-file", manifest, "--execute"]);
  };
  const attemptedThisRun = new Set();
  try {
    await save();
    while (!stopping) {
      const snapshot = await json(join(dir, "catalog.json"));
      await readCohort(manifest, snapshot.games);
      const plan = cohortPlan(snapshot, ids, state.attempts);
      const work = [...new Set([...plan.refine, ...plan.collect])].filter(id => !attemptedThisRun.has(id)).slice(0, 10);
      if (!work.length) break;
      state.cycles++;
      for (const id of work) {
        if (stopping) break;
        state.currentId = id;
        if (plan.collect.includes(id)) await run("build", ["collect", "--id", id, "--limit", "1"]);
        if (stopping) break;
        const fresh = await json(join(dir, "catalog.json"));
        if (cohortPlan(fresh, ids, state.attempts).refine.includes(id)) {
          await run("build", ["refine", "--id", id, "--limit", "1"]);
          if (!stopping) state.attempts[id] = { refined: true, at: new Date().toISOString() };
        }
        attemptedThisRun.add(id); await save();
      }
      if (!stopping) await review();
      state.progress = cohortPlan(await json(join(dir, "catalog.json")), ids, state.attempts); await save();
    }
    if (!stopping) await review();
    const current = await json(join(dir, "catalog.json"));
    state.progress = cohortPlan(current, ids, state.attempts);
    const games = inCohort(current.games, ids).filter(g => g.image_url || g.description);
    state.unreviewed = pendingReviewGames(games, await readReviewRecords(join(dir, "review")), { all: true, requireVisual: true }).map(g => g.id);
    state.status = stopping ? (state.stopReason || "interrupted") : state.progress.empty.length || state.progress.v3 < ids.size || (!policy.noLlm && state.unreviewed.length) ? "partial" : policy.noLlm ? "automatic_processed" : "processed";
  } catch (error) { state.status = "interrupted"; state.errors.push(error.message); throw error; }
  finally {
    clearTimeout(deadlineTimer);
    state.finishedAt = new Date().toISOString(); await save();
    process.off("SIGTERM", stop); process.off("SIGINT", stop); await unlink(lockPath);
    console.log(JSON.stringify({ checkpoint: toStoredPath(checkpoint, dir), status: state.status, progress: state.progress, errors: state.errors }));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
