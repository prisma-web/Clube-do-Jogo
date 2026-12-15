import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { ANNOUNCEMENT_DISCOVERY_DAYS, ANNOUNCEMENT_WINDOW_DAYS, isRecentAnnouncement } from "../../packages/domain/src/announcement.ts";
import { shiftDay } from "../../packages/domain/src/dates.ts";
import { isUpcoming } from "../../packages/domain/src/release-date.ts";
import { atomic, fetcher, loadEntity, readJson, withWorkerLock } from "./enrich-lib.mjs";
import { loadState, saveState } from "./enrich.mjs";
import {
  ANNOUNCEMENT_LANE,
  announcementQuery,
  lastQidCreatedBefore,
  newItemsQuery,
  applySignals,
  createdPath,
  needsCreatedDate,
  planAdmissions,
  readCreated,
  studioIds,
  unsettledRelease,
} from "./announcements-lib.mjs";

const stamp = () => new Date().toISOString();
const day = (now = new Date()) => now.toISOString().slice(0, 10);

export async function backupOnce(dir, file, now = new Date()) {
  const folder = resolve(dir, "..", "backups", `${day(now).replaceAll("-", "")}-anuncios`);
  const target = resolve(folder, basename(file));
  try {
    await stat(target);
    return { target, created: false };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(folder, { recursive: true });
  await copyFile(resolve(dir, file), target);
  return { target, created: true };
}

async function backfill(dir, { execute }) {
  const run = async () => {
    const state = await loadState(dir);
    const counts = { games: state.games.length, withEntity: 0, announced: 0, p6949: 0, created: 0, pending: 0, projected: 0, popularity: 0 };
    for (const game of state.games) {
      if (!game.qid) continue;
      const entity = await loadEntity(dir, game.qid);
      if (!entity || entity.missing !== undefined) continue;
      counts.withEntity++;
      const changed = applySignals(game, entity, await readCreated(dir, game.qid));
      if (changed.projected) counts.projected++;
      if (changed.popularity) counts.popularity++;
      if (game.announcement) counts.announced++;
      if (game.announcement?.source === "wikidata-p6949") counts.p6949++;
      if (game.announcement?.source === "wikidata-created") counts.created++;
      if (game.releasePending) counts.pending++;
    }
    const report = { command: "backfill", execute, ...counts };
    if (execute && (counts.projected || counts.popularity)) {
      report.backup = await backupOnce(dir, "catalog.json");
      await saveState(dir, state);
    }
    return report;
  };
  return execute ? withWorkerLock(dir, run) : run();
}

async function created(dir, { execute, limit }) {
  const state = await loadState(dir);
  const pending = [];
  for (const game of state.games) {
    if (!["ready", "review"].includes(game.readiness) || !unsettledRelease(game)) continue;
    if (await readCreated(dir, game.qid)) continue;
    if (needsCreatedDate(game, await loadEntity(dir, game.qid))) pending.push(game);
  }
  const selected = pending.slice(0, limit);
  const report = { command: "created", execute, eligible: pending.length, selected: selected.length, fetched: 0, failed: [] };
  if (!execute) return { ...report, sample: selected.slice(0, 10).map((game) => `${game.title} (${game.qid})`) };
  const http = fetcher(dir);
  await mkdir(resolve(dir, "cache/created"), { recursive: true });
  for (const game of selected) {
    const url = new URL("https://www.wikidata.org/w/api.php");
    url.search = new URLSearchParams({
      action: "query", prop: "revisions", titles: game.qid, rvlimit: "1", rvdir: "newer", rvprop: "timestamp", format: "json", maxlag: "5",
    });
    try {
      const answer = await http.json(url.href, { ttlDays: 0, cap: 200_000 });
      const page = Object.values(answer?.query?.pages || {})[0];
      const timestamp = page?.revisions?.[0]?.timestamp;
      if (!/^\d{4}-\d{2}-\d{2}T/.test(timestamp || "")) throw new Error("sem revisão");
      await atomic(createdPath(dir, game.qid), { qid: game.qid, created: timestamp, checkedAt: stamp(), source: "wikidata-first-revision" });
      report.fetched++;
    } catch (error) {
      report.failed.push({ qid: game.qid, error: error.message });
    }
  }
  return { ...report, requests: http.counters.requests };
}

async function wikidataEntities(http, qids, props = "claims|labels|sitelinks") {
  const out = {};
  for (let offset = 0; offset < qids.length; offset += 50) {
    const url = new URL("https://www.wikidata.org/w/api.php");
    url.search = new URLSearchParams({
      action: "wbgetentities", ids: qids.slice(offset, offset + 50).join("|"), props,
      languages: "pt|en|mul|pt-br", format: "json", maxlag: "5",
    });
    Object.assign(out, (await http.json(url.href, { ttlDays: 1, cap: 8_000_000 })).entities || {});
  }
  return out;
}

async function sparql(http, query) {
  const url = new URL("https://query.wikidata.org/sparql");
  url.search = new URLSearchParams({ query, format: "json" });
  return (await http.json(url.href, { ttlDays: 0.25, cap: 4_000_000 })).results?.bindings || [];
}

async function createdDate(dir, http, qid) {
  const known = await readCreated(dir, qid);
  if (known) return known;
  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", prop: "revisions", titles: qid, rvlimit: "1", rvdir: "newer", rvprop: "timestamp", format: "json", maxlag: "5",
  });
  const page = Object.values((await http.json(url.href, { ttlDays: 0, cap: 200_000 }))?.query?.pages || {})[0];
  const timestamp = page?.revisions?.[0]?.timestamp;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(timestamp || "")) return null;
  await mkdir(resolve(dir, "cache/created"), { recursive: true });
  await atomic(createdPath(dir, qid), { qid, created: timestamp, checkedAt: stamp(), source: "wikidata-first-revision" });
  return timestamp;
}

async function knownCreatedDates(dir) {
  const folder = resolve(dir, "cache/created");
  const names = (await readdir(folder).catch(() => [])).filter((name) => /^Q\d+\.json$/.test(name));
  return Promise.all(names.map((name) => readJson(resolve(folder, name), {})));
}

async function discover(dir, { execute, days, now = new Date() }) {
  const run = async () => {
    const http = fetcher(dir);
    const start = shiftDay(day(now), -days);
    const byQid = new Map();
    for (const row of await sparql(http, announcementQuery(start, day(now)))) {
      const qid = row.game.value.split("/").at(-1);
      const date = row.date.value.slice(0, 10);
      if (!byQid.has(qid) || date < byQid.get(qid).date) byQid.set(qid, { qid, date, sitelinks: Number(row.links.value), via: "wikidata-p6949" });
    }
    const index = await readJson(resolve(dir, "priority-index.json"), null);
    if (!Array.isArray(index?.games)) throw new Error("priority_index_missing");
    const state = await loadState(dir);
    const inCatalog = new Set(state.games.map((game) => game.qid));
    const indexed = new Set(index.games.map((row) => row.qid));
    const afterQid = lastQidCreatedBefore(await knownCreatedDates(dir), start);
    const newItems = { afterQid, found: 0, createdInWindow: 0 };
    if (afterQid) {
      const rows = await sparql(http, newItemsQuery(afterQid, start));
      newItems.found = rows.length;
      for (const row of rows) {
        const qid = row.game.value.split("/").at(-1);
        if (byQid.has(qid) || inCatalog.has(qid) || indexed.has(qid)) continue;
        const created = await createdDate(dir, http, qid);
        if (!created || created.slice(0, 10) < start) continue;
        newItems.createdInWindow++;
        byQid.set(qid, { qid, date: created.slice(0, 10), sitelinks: Number(row.links.value), via: "wikidata-created" });
      }
    }
    const candidates = [...byQid.values()].sort((a, b) => b.date.localeCompare(a.date) || b.sitelinks - a.sitelinks);
    const unknown = candidates.filter((candidate) => !inCatalog.has(candidate.qid) && !indexed.has(candidate.qid));
    const entities = await wikidataEntities(http, unknown.map((candidate) => candidate.qid));
    const studios = await wikidataEntities(http, [...new Set(unknown.flatMap((candidate) => studioIds(entities[candidate.qid])))], "sitelinks");
    const { rows, skipped } = planAdmissions({ candidates: unknown, entities, studios, index, games: state.games, now });
    const queued = new Set((await readdir(resolve(dir, "requests")).catch(() => [])).filter((name) => name.endsWith(".json")));
    const requests = [...rows.map((row) => row.id), ...index.games
      .filter((row) => byQid.has(row.qid) && !inCatalog.has(row.qid))
      .map((row) => row.id)].filter((id) => !queued.has(`${id}.json`));
    const report = {
      command: "discover", execute, window: { from: start, to: day(now), days }, announced: candidates.length, newItems,
      alreadyInCatalog: candidates.length - unknown.length, admitted: rows.length, requests: requests.length, skipped: skipped.length,
      admittedTitles: rows.map((row) => `${row.title} (${row.qid}, ${row.signals.announcedAt}, ${row.signals.announcedVia}, ${row.signals.sitelinks} sitelinks)`), skippedSample: skipped.slice(0, 20),
      requestsToWikimedia: http.counters.requests,
    };
    if (execute) {
      for (const row of rows) await atomic(resolve(dir, "cache/entities", `${row.qid}.json`), entities[row.qid]);
      if (rows.length) {
        report.backup = await backupOnce(dir, "priority-index.json", now);
        index.games.push(...rows);
        await atomic(resolve(dir, "priority-index.json"), JSON.stringify(index));
      }
      await mkdir(resolve(dir, "requests"), { recursive: true });
      for (const id of requests)
        await atomic(resolve(dir, "requests", `${id}.json`), { schema: 1, gameId: id, requestedAt: stamp(), source: ANNOUNCEMENT_LANE });
      await mkdir(resolve(dir, "announcements"), { recursive: true });
      await atomic(resolve(dir, "announcements", `discover-${stamp().replace(/[:.]/g, "-")}.json`), { ...report, candidates, skipped });
    }
    return report;
  };
  return execute ? withWorkerLock(dir, run) : run();
}

async function report(dir, { today = day(), top = 15 } = {}) {
  const { createFileCatalog, projectRecord } = await import("../../apps/web/src/lib/file-catalog.ts");
  const state = await loadState(dir);
  const ready = state.games.filter((game) => game.readiness === "ready");
  const projected = ready.map((record) => ({ record, game: projectRecord(record) })).filter((row) => row.game);
  const upcoming = projected.filter(({ game }) => isUpcoming(game, today));
  const catalog = createFileCatalog(dir, { now: () => new Date(`${today}T12:00:00Z`) });
  const list = async (sort, announcedWithinDays) =>
    (await catalog.search("", { sort, limit: top, ...(announcedWithinDays ? { announcedWithinDays } : {}) })).map((game) => ({
      title: game.title,
      release: game.release_date || game.release_year || "sem data",
      announced: game.announced_at ? `${game.announced_at} (${game.announced_source})` : null,
    }));
  const moves = state.games.flatMap((game) => (game.provenance?.releaseMoves || []).map((move) => ({ title: game.title, ...move })));
  const lanes = {};
  const index = await readJson(resolve(dir, "priority-index.json"), { games: [] });
  for (const row of index.games.filter((row) => row.lane === ANNOUNCEMENT_LANE)) {
    const game = state.games.find((entry) => entry.qid === row.qid);
    const key = game ? game.readiness : "not-collected";
    lanes[key] = (lanes[key] || 0) + 1;
  }
  return {
    command: "report", today,
    unreleased: {
      total: upcoming.length,
      withAnnouncement: upcoming.filter(({ game }) => game.announced_at).length,
      bySource: upcoming.reduce((acc, { game }) => ({ ...acc, [game.announced_source || "none"]: (acc[game.announced_source || "none"] || 0) + 1 }), {}),
      undated: upcoming.filter(({ game }) => !game.release_date && !game.release_year).length,
    },
    announcementsInWindow: {
      home: projected.filter(({ game }) => isRecentAnnouncement(game, today, shiftDay(today, -ANNOUNCEMENT_WINDOW_DAYS.home))).length,
      list: projected.filter(({ game }) => isRecentAnnouncement(game, today, shiftDay(today, -ANNOUNCEMENT_WINDOW_DAYS.list))).length,
      homeWithoutVerticalCover: projected.filter(({ record, game }) =>
        isRecentAnnouncement(game, today, shiftDay(today, -ANNOUNCEMENT_WINDOW_DAYS.home)) && record.provenance?.cover?.orientation !== "vertical").length,
    },
    readyWithPopularity: ready.filter((game) => Number(game.popularity) > 0).length,
    releaseMoves: { total: moves.length, games: new Set(moves.map((move) => move.title)).size, sample: moves.slice(-20) },
    announcementLane: lanes,
    futuros: await list("anticipated"),
    anuncios: await list("announced", ANNOUNCEMENT_WINDOW_DAYS.home),
  };
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
      execute: { type: "boolean", default: false },
      days: { type: "string", default: String(ANNOUNCEMENT_DISCOVERY_DAYS) },
      limit: { type: "string", default: "200" },
      today: { type: "string" },
    },
  });
  const dir = resolve(values.dir);
  const days = Number(values.days);
  const limit = Number(values.limit);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("--days must be between 1 and 365");
  if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new Error("--limit must be between 1 and 2000");
  const command = positionals[0] || "report";
  if (command === "backfill") return backfill(dir, values);
  if (command === "created") return created(dir, { execute: values.execute, limit });
  if (command === "discover") return discover(dir, { execute: values.execute, days });
  if (command === "report") return report(dir, { today: values.today || day() });
  throw new Error(`unknown command: ${command} (backfill | created | discover | report)`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
  main().then((result) => console.log(JSON.stringify(result, null, 2)), (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

