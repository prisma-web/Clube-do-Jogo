// Resumable coordinator; default serial. Each child reviews at most ten games.
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir, rename, open, unlink } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { main as reviewMain, selectReviewGames, pendingReviewGames, readReviewRecords } from "./review.mjs";
import { MEDIA_VERSION } from "./media.mjs";
import { readCohort, inCohort } from "./cohort.mjs";
import { DEFAULT_PROVIDER, providerConfig } from "./llm-providers.mjs";
import { toStoredPath } from "./paths.mjs";

export function reserveBatch(games, reserved, deferred, count) {
  const selected = games.filter((game) => !reserved.has(game.id) && !deferred.has(game.id)).slice(0, count);
  for (const game of selected) reserved.add(game.id);
  return selected;
}

export const idleWorkerDisposition = (stopping, reservedCount, childCount) =>
  !stopping && (reservedCount > 0 || childCount > 0) ? "wait" : "stop";

async function acquireLock(path) {
  let handle;
  try { handle = await open(path, "wx"); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const prior = JSON.parse(await readFile(path, "utf8"));
    if (!Number.isInteger(prior.pid) || prior.pid < 1) throw new Error("invalid_review_batch_lock");
    try { process.kill(prior.pid, 0); throw new Error(`review_batch_already_running:${prior.pid}`); }
    catch (e) { if (e.code !== "ESRCH") throw e; }
    await unlink(path);
    handle = await open(path, "wx");
  }
  await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  await handle.close();
}

async function runChild(args, children) {
  return new Promise((accept, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=256", join(dirname(fileURLToPath(import.meta.url)), "review-llm.mjs"), ...args],
      { stdio: ["ignore", "pipe", "pipe"], shell: false });
    children.add(child);
    let stdout = "", stderr = "";
    child.stdout.on("data", (chunk) => { stdout = (stdout + chunk).slice(-32_000); });
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); });
    child.on("error", (error) => { children.delete(child); reject(error); });
    child.on("close", (code) => {
      children.delete(child);
      if (code !== 0) return reject(new Error(`review_child_failed:${code}:${stderr || stdout}`));
      try {
        const result = JSON.parse(stdout.trim().split("\n").at(-1));
        if (!Number.isInteger(result.recorded)) throw new Error("missing_recorded_count");
        accept(result);
      } catch (error) { reject(error); }
    });
  });
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    limit: { type: "string", default: "1500" }, count: { type: "string", default: "10" },
    concurrency: { type: "string", default: "1" }, "target-media-version": { type: "string", default: String(MEDIA_VERSION) },
    provider: { type: "string", default: process.env.CATALOG_LLM_PROVIDER || DEFAULT_PROVIDER },
    model: { type: "string", default: process.env.CATALOG_MODEL },
    "budget-usd": { type: "string", default: process.env.CATALOG_LLM_BUDGET_USD },
    "timeout-minutes": { type: "string", default: "15" },
    effort: { type: "string", default: process.env.CATALOG_REASONING_EFFORT || "high" },
    execute: { type: "boolean", default: false }, "max-batches": { type: "string", default: "200" },
    "ids-file": { type: "string" },
  } });
  const limit = Number(values.limit), count = Number(values.count), concurrency = Number(values.concurrency),
    targetMediaVersion = Number(values["target-media-version"]), maxBatches = Number(values["max-batches"]);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000 || !Number.isInteger(count) || count < 1 || count > 10 ||
      ![1, 2].includes(concurrency) || !Number.isInteger(targetMediaVersion) || targetMediaVersion < 1 ||
      !Number.isInteger(maxBatches) || maxBatches < 1 || maxBatches > 1000) throw new Error("invalid_batch_limits");
  const llm = providerConfig({ provider: values.provider, model: values.model, effort: values.effort });
  const dir = resolve(values.dir), reviewDir = join(dir, "review");
  const loadPending = async () => {
    const catalog = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    const ids = await readCohort(values["ids-file"], catalog.games);
    const games = selectReviewGames({ ...catalog, games: inCohort(catalog.games, ids) }, { populated: true, targetMediaVersion, limit });
    return pendingReviewGames(games, await readReviewRecords(reviewDir), { all: true, requireVisual: true });
  };
  const initial = await loadPending();
  if (!values.execute) { console.log(JSON.stringify({ execute: false, pending: initial.length, limit, count, concurrency, targetMediaVersion, provider: values.provider, model: llm.model, effort: llm.effort, paidApi: llm.paidApi })); return; }
  await mkdir(reviewDir, { recursive: true });
  const lock = join(reviewDir, "batch.lock");
  await acquireLock(lock);
  const reserved = new Set(), deferred = new Set(), children = new Set();
  const state = { schema: 1, id: randomUUID(), startedAt: new Date().toISOString(), status: "running", provider: values.provider, model: llm.model,
    effort: llm.effort, targetMediaVersion, concurrency, limit, processed: 0, completedBatches: 0, launchedBatches: 0,
    results: [], errors: [], initiallyPending: initial.length, requireVisual: true, visuallyReviewed: 0 };
  const checkpoint = async () => {
    const path = join(reviewDir, "batch-checkpoint.json"), temp = `${path}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify({ ...state, activeIds: [...reserved], deferredIds: [...deferred], updatedAt: new Date().toISOString() }, null, 2));
    await rename(temp, path);
  };
  let stopping = false;
  const stop = () => { stopping = true; for (const child of children) child.kill("SIGTERM"); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  const worker = async () => {
    while (!stopping && state.launchedBatches < maxBatches) {
      const pending = await loadPending();
      if (stopping || state.launchedBatches >= maxBatches) break;
      const batch = reserveBatch(pending, reserved, deferred, count);
      if (!batch.length) {
        if (idleWorkerDisposition(stopping, reserved.size, children.size) === "stop") break;
        await new Promise((accept) => setTimeout(accept, 2000));
        continue;
      }
      state.launchedBatches++;
      const input = join(reviewDir, `batch-${Date.now()}-${randomUUID()}.json`);
      try {
        await checkpoint();
        await reviewMain(["export", "--dir", dir, "--limit", "10000", "--populated", "--target-media-version", String(targetMediaVersion),
          "--all", "--require-visual", "--count", String(count), "--output", input, ...batch.flatMap((g) => ["--id", g.id])]);
        const result = await runChild(["--dir", dir, "--input", input, "--provider", values.provider, "--model", llm.model, "--effort", llm.effort,
          "--timeout-minutes", values["timeout-minutes"], ...(values["budget-usd"] ? ["--budget-usd", values["budget-usd"]] : []), "--execute"], children);
        state.processed += result.recorded; state.completedBatches++;
        state.visuallyReviewed += result.visuallyReviewed || 0;
        for (const id of result.uninspectedIds || []) deferred.add(id);
        state.results.push({ ids: batch.map((g) => g.id), recorded: result.recorded, visuallyReviewed: result.visuallyReviewed || 0,
          uninspectedIds: result.uninspectedIds || [], rejectedDecisions: result.rejectedDecisions || [], output: toStoredPath(result.output, dir), executionId: result.execution?.id });
        console.log(JSON.stringify({ processed: state.processed, visuallyReviewed: state.visuallyReviewed, completedBatches: state.completedBatches, activeGames: reserved.size - batch.length }));
      } catch (error) {
        state.errors.push({ ids: batch.map((g) => g.id), input: toStoredPath(input, dir), error: error.message });
        for (const game of batch) deferred.add(game.id);
        // Stale snapshots can be reviewed after collection settles; quota/model/resource errors stop new work.
        if (!/stale_batch|stale_or_unknown_game/.test(error.message)) stopping = true;
        console.error(error.message);
      } finally {
        for (const game of batch) reserved.delete(game.id);
        await checkpoint();
      }
    }
  };
  try {
    await checkpoint();
    const settled = await Promise.allSettled(Array.from({ length: concurrency }, worker));
    for (const result of settled) if (result.status === "rejected") state.errors.push({ error: result.reason?.message || String(result.reason) });
    state.remaining = (await loadPending()).length;
    state.status = stopping || state.errors.length ? "interrupted" : state.remaining ? "partial" : "completed";
    state.finishedAt = new Date().toISOString();
    await checkpoint();
    await reviewMain(["audit", "--dir", dir, "--limit", String(limit), "--populated"]);
    console.log(JSON.stringify({ checkpoint: "review/batch-checkpoint.json", status: state.status, processed: state.processed, remaining: state.remaining, errors: state.errors.length }));
    if (state.errors.length) process.exitCode = 1;
  } finally {
    process.off("SIGINT", stop); process.off("SIGTERM", stop);
    await unlink(lock);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
