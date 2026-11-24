// Bulk, resumable enrichment of the local catalog. No model calls.
//
//   measure           coverage and media bytes (read-only)
//   years             fill release_year from stored release rows (offline)
//   covers            find portrait covers for landscape/missing ones (Steam, GOG, Wikipedias, archives)
//   trailers          find and validate YouTube trailers (Wikidata, GOG, archives, pending proposals)
//   reject-cover      drop a staged cover after a visual check (--id UUID --label "reason")
//   reject-trailer    remove a published trailer and remember its URL (--id UUID --label "reason")
//   editions          paired releases (Wikidata) → one staged box art per edition
//   apply             publish the staged covers/trailers/editions into catalog.json
//
// Discovery passes only write under <data>/enrich/ and <data>/cache/enrich/; they can run
// while the collector works. `years` and `apply` mutate catalog.json and take worker.lock.
// Every mutating command is a dry run without --execute.
import { mkdir, readFile, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import {
  atomic, backfillDerivedYear, coverage, fillYear, mediaBytes, readJson, withWorkerLock, readiness,
} from "./enrich-lib.mjs";

const stamp = () => new Date().toISOString();

async function loadState(dir) {
  const state = await readJson(resolve(dir, "catalog.json"), null);
  if (state?.schema !== 1 || !Array.isArray(state.games)) throw new Error("invalid_catalog");
  return state;
}
/** Same counters the collector maintains, then one atomic write. */
export async function saveState(dir, state) {
  state.stats = {
    ...state.stats,
    total: state.games.length,
    ready: state.games.filter((g) => g.readiness === "ready").length,
    review: state.games.filter((g) => g.readiness === "review").length,
    collected: state.games.filter((g) => g.readiness === "collected").length,
    updatedAt: stamp(),
  };
  await atomic(resolve(dir, "catalog.json"), JSON.stringify(state));
}
/** catalog.json.bak-<yyyymmdd>, written once per day before the first bulk rewrite. */
export async function backup(dir) {
  const day = stamp().slice(0, 10).replaceAll("-", "");
  const target = resolve(dir, `catalog.json.bak-${day}`);
  try { await readFile(target, { flag: "r" }).then(() => {}); return { target, created: false }; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  await copyFile(resolve(dir, "catalog.json"), target);
  return { target, created: true };
}

async function measure(dir) {
  const state = await loadState(dir);
  return { at: stamp(), coverage: coverage(state.games), bytes: await mediaBytes(dir) };
}

async function years(dir, { execute }) {
  const run = async () => {
    const state = await loadState(dir);
    const before = coverage(state.games);
    const changed = [];
    let marked = 0;
    for (const game of state.games) {
      const previous = game.release_year;
      if (fillYear(game)) {
        game.revision = (Number(game.revision) || 1) + 1;
        changed.push({ id: game.id, title: game.title, from: previous ?? null, to: game.release_year });
      } else if (backfillDerivedYear(game)) marked++;
    }
    const report = { command: "years", execute, changed: changed.length, marked, before: before.readyWithYear,
      after: coverage(state.games).readyWithYear, sample: changed.slice(0, 5) };
    if (execute && (changed.length || marked)) {
      report.backup = await backup(dir);
      await saveState(dir, state);
      await mkdir(resolve(dir, "enrich"), { recursive: true });
      if (changed.length) await atomic(resolve(dir, "enrich", `years-${stamp().replace(/[:.]/g, "-")}.json`), { at: stamp(), changed });
    }
    return report;
  };
  return execute ? withWorkerLock(dir, run) : run();
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false },
    limit: { type: "string" },
    id: { type: "string", multiple: true },
    label: { type: "string" },
    retry: { type: "boolean", default: false },
  } });
  const dir = resolve(values.dir), command = positionals[0] || "measure";
  const options = { execute: values.execute, limit: values.limit ? Number(values.limit) : Infinity, ids: values.id, label: values.label, retry: values.retry };
  let report;
  if (command === "measure") {
    report = await measure(dir);
    if (values.label) {
      await mkdir(resolve(dir, "enrich"), { recursive: true });
      await atomic(resolve(dir, "enrich", `measure-${values.label}.json`), report);
    }
  } else if (command === "years") report = await years(dir, options);
  else if (command === "covers") report = await (await import("./enrich-covers.mjs")).discoverCovers(dir, options);
  else if (command === "trailers") report = await (await import("./enrich-trailers.mjs")).discoverTrailers(dir, options);
  else if (command === "reject-cover") {
    // enrich.mjs reject-cover --id UUID --label "motivo": verdict of a visual check.
    const { rejectStagedCover } = await import("./enrich-covers.mjs");
    if (!values.id?.length || !values.label) throw new Error("reject-cover needs --id and --label <reason>");
    report = { command, reason: values.label, rejected: [] };
    for (const id of values.id) if (await rejectStagedCover(dir, id, values.label)) report.rejected.push(id);
  }
  else if (command === "reject-trailer") {
    // Same record the collector writes for `refine --id UUID --reject-trailer`, without a new refinement.
    if (!values.id?.length || !values.label) throw new Error("reject-trailer needs --id and --label <reason>");
    report = await withWorkerLock(dir, async () => {
      const state = await loadState(dir), rejected = [];
      for (const game of state.games.filter((entry) => values.id.includes(entry.id) && entry.trailer_url)) {
        (game.provenance.rejectedTrailers ||= []).push({ ...game.provenance.trailer, url: game.trailer_url, reason: values.label, rejectedAt: stamp() });
        game.trailer_url = null;
        delete game.provenance.trailer;
        game.revision = (Number(game.revision) || 1) + 1;
        rejected.push(game.title);
      }
      if (rejected.length) await saveState(dir, state);
      return { command, reason: values.label, rejected };
    });
  }
  else if (command === "editions") report = await (await import("./editions.mjs")).discoverEditions(dir, options);
  else if (command === "apply") report = await (await import("./enrich-apply.mjs")).applyStaged(dir, options);
  else throw new Error(`invalid_command:${command}`);
  console.log(JSON.stringify(report, null, 1));
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });

export { loadState, readiness };
