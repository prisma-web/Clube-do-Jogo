import { readFile, writeFile, rename, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { legacyRelative } from "./paths.mjs";
import { legacyDecisionDigest, decisionDigest } from "./review-apply.mjs";
import { reviewApplicationKey, legacyReviewApplicationKey } from "./apply-review-batch.mjs";
import { reviewFingerprint } from "./review.mjs";

const LOCKS = ["worker.lock", "refine-batch.lock", "platform-cohort.lock", "review/batch.lock", "review/apply-batch.lock"];
const exists = (path) => stat(path).then(() => true, (error) => { if (error.code === "ENOENT") return false; throw error; });
const list = async (path, pattern) => (await readdir(path).catch((e) => { if (e.code === "ENOENT") return []; throw e; }))
  .filter((name) => pattern.test(name)).sort();

export function portableJson(value, counter = { paths: 0 }) {
  if (typeof value === "string") {
    const rel = legacyRelative(value);
    if (rel !== null && rel !== value) { counter.paths++; return rel; }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => portableJson(item, counter));
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, portableJson(item, counter)]));
  return value;
}

export function hashMaps(decisions) {
  const digests = new Map(), keys = new Map();
  for (const decision of decisions) {
    const oldDigest = legacyDecisionDigest(decision), newDigest = decisionDigest(decision);
    if (oldDigest !== newDigest) digests.set(oldDigest, newDigest);
    const oldKey = legacyReviewApplicationKey(decision), newKey = reviewApplicationKey(decision);
    if (oldKey !== newKey) keys.set(oldKey, newKey);
  }
  return { digests, keys };
}

export function migrateCatalog(catalog, digests) {
  const counter = { paths: 0 }, stats = { digests: 0 };
  const fix = (entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const next = { ...entry };
    if (Array.isArray(entry.evidence)) next.evidence = portableJson(entry.evidence, counter);
    if (digests.has(entry.decisionDigest)) { next.decisionDigest = digests.get(entry.decisionDigest); stats.digests++; }
    return next;
  };
  for (const game of catalog.games || []) {
    const p = game.provenance;
    if (!p) continue;
    if (p.llmRefinement) p.llmRefinement = fix(p.llmRefinement);
    if (Array.isArray(p.llmRefinementHistory)) p.llmRefinementHistory = p.llmRefinementHistory.map(fix);
  }
  return { ...stats, paths: counter.paths };
}

export function migrateApplyState(state, keys) {
  const counter = { paths: 0 };
  let renamed = 0;
  const attempts = {};
  for (const [key, attempt] of Object.entries(state.attempts || {})) {
    const next = keys.get(key) || key;
    if (next !== key) renamed++;
    if (!(next in attempts) || next === key) attempts[next] = portableJson(attempt, counter);
  }
  return { state: { ...portableJson(state, counter), attempts }, renamed, paths: counter.paths };
}

const indentOf = (text) => /^\{\n( +)"/.exec(text)?.[1].length || 0;
async function writeJson(path, value, indent) {
  const tmp = `${path}.migrate.tmp`;
  await writeFile(tmp, indent ? JSON.stringify(value, null, indent) : JSON.stringify(value));
  await rename(tmp, path);
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false },
  } });
  const dir = resolve(values.dir), reviewDir = join(dir, "review");
  for (const lock of LOCKS) if (await exists(join(dir, lock))) throw new Error(`executor_lock_present:${lock}`);
  const readJson = async (path) => { const text = await readFile(path, "utf8"); return { text, value: JSON.parse(text) }; };

  const sidecars = (await list(reviewDir, /^decisions-.*\.json$/)).map((name) => join(reviewDir, name));
  const applyInputs = (await list(reviewDir, /^apply-input-.*\.json$/)).map((name) => join(reviewDir, name));
  const runDirs = (await list(join(reviewDir, "runs"), /^\d+-/)).map((name) => join(reviewDir, "runs", name));
  const runFiles = [];
  for (const run of runDirs) for (const name of ["decisions.json", "execution.json"])
    if (await exists(join(run, name))) runFiles.push(join(run, name));
  const decisions = [];
  for (const path of [...sidecars, ...applyInputs, ...runFiles.filter((p) => p.endsWith("decisions.json"))])
    decisions.push(...((await readJson(path)).value.decisions || []));
  const { digests, keys } = hashMaps(decisions);
  const report = { dir, dryRun: !values.execute, decisionsScanned: decisions.length, digestMappings: digests.size,
    keyMappings: keys.size, files: [] };

  const catalogPath = join(dir, "catalog.json");
  if (await exists(catalogPath)) {
    const { text, value: catalog } = await readJson(catalogPath);
    const before = new Map(catalog.games.map((game) => [game.id, reviewFingerprint(game)]));
    const counts = migrateCatalog(catalog, digests);
    const drift = catalog.games.filter((game) => before.get(game.id) !== reviewFingerprint(game)).length;
    if (drift) throw new Error(`fingerprint_drift:${drift}`);
    if (counts.paths || counts.digests) {
      report.files.push({ file: "catalog.json", ...counts });
      if (values.execute) await writeJson(catalogPath, catalog, indentOf(text));
    }
  }
  const applyStatePath = join(reviewDir, "apply-state.json");
  if (await exists(applyStatePath)) {
    const { text, value } = await readJson(applyStatePath);
    const { state, renamed, paths } = migrateApplyState(value, keys);
    if (renamed || paths) {
      report.files.push({ file: "review/apply-state.json", renamedKeys: renamed, paths });
      if (values.execute) await writeJson(applyStatePath, state, indentOf(text));
    }
  }
  const plain = [...sidecars, ...applyInputs, ...runFiles,
    ...(await list(reviewDir, /^(batch-.*|partial-.*|batch-checkpoint)\.json$/)).map((name) => join(reviewDir, name)),
    ...["platform-cohort-state.json", "platform-cohort-649.json", "platform-coverage.json", "refine-batch.json"].map((name) => join(dir, name))];
  for (const path of plain) {
    if (!(await exists(path))) continue;
    const { text, value } = await readJson(path);
    const counter = { paths: 0 };
    const next = portableJson(value, counter);
    if (!counter.paths) continue;
    report.files.push({ file: path.slice(dir.length + 1), paths: counter.paths });
    if (values.execute) await writeJson(path, next, indentOf(text));
  }
  report.filesChanged = report.files.length;
  report.pathsRewritten = report.files.reduce((total, file) => total + (file.paths || 0), 0);
  console.log(JSON.stringify({ ...report, files: report.files.length > 12 ? [...report.files.slice(0, 12), { more: report.files.length - 12 }] : report.files }, null, 2));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
