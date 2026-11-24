// Reconciles the games production references (IGDB-based `games` table) with CGDB, so no
// vote, backlog, note or GOTY entry is lost at the switch. Re-run with a fresh export right
// before the switch (docs/deploy-runbook.md, section 5). No model calls; production is never
// contacted: the inputs are JSONL exports (public game data only).
//
//   match              offline: mapping, to-add list and summary under <data>/legacy/
//   resolve            Wikidata (IGDB id P9043) and English Wikipedia identities for what
//                      CGDB lacks; cached in <data>/legacy/identities.json [--refresh]
//   admit [--execute]  known identities → priority index + collection request (requests/<id>.json);
//                      then run the collector: CATALOG_SKIP_GALLERY=1 npm run catalog:mvp -- collect
//   legacy [--execute] records for real games without identity (override `legacy: true`) and the
//                      missing fields of mapped games the collector left unready: production data
//                      and the production cover, re-encoded; readiness "legacy" (not in search)
//
// Inputs: --input <prod-referenced-games.jsonl> --goty <prod-unlinked-goty.jsonl>
// (default <data>/legacy/export/). Decisions reviewed by a person: legacy-overrides.json.
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { copyFile, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { atomic, fetcher, loadEntity, readJson, readiness, values, withWorkerLock } from "./enrich-lib.mjs";
import { loadState, saveState } from "./enrich.mjs";
import { encodeCover } from "./media.mjs";
import { privateAddress } from "./policy.mjs";
import { migrateGame, setCollectedSynopsis } from "./synopses.mjs";
import { admissibleIdentity } from "../catalog-priority/identity-policy.mjs";
import { identity } from "../catalog-priority/rank.mjs";
import { buildIndex, gotyRows, legacyId, matchRow, summarize, titleKey } from "./legacy-match.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const stamp = () => new Date().toISOString();
const compactStamp = () => stamp().replace(/[-:]/g, "").replace(/\.\d+Z$/, "");

export async function readJsonl(file) {
  const text = await readFile(file, "utf8");
  return text.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
}
export async function loadOverrides(file = resolve(here, "legacy-overrides.json")) {
  const data = await readJson(file, { overrides: [] });
  const map = new Map();
  for (const entry of data.overrides || []) {
    if (!entry.reason || (!entry.qid && !entry.legacy) || (entry.qid && !/^Q\d+$/.test(entry.qid)))
      throw new Error(`invalid_override:${entry.igdb_id || entry.title}`);
    if (entry.igdb_id) map.set(String(entry.igdb_id), entry);
    else if (entry.title) map.set(`title:${titleKey(entry.title)}`, entry);
    else throw new Error("override_without_key");
  }
  return map;
}

const entityLabels = (entity) => Object.values(entity?.labels || {}).map((l) => l.value).filter(Boolean);
/** IGDB numeric ids on a Wikidata item: qualifier P9043 of P5794 (slug), or P9043 itself. */
export function igdbIds(entity) {
  const ids = new Set();
  for (const claim of entity?.claims?.P5794 || [])
    for (const q of claim.qualifiers?.P9043 || []) if (q.datavalue?.value) ids.add(String(q.datavalue.value));
  for (const id of values(entity, "P9043")) ids.add(String(id));
  return [...ids];
}
const earliestYear = (entity) => {
  const years = (entity?.claims?.P577 || []).map((c) => Number(/^\+?(\d{4})/.exec(c.mainsnak?.datavalue?.value?.time || "")?.[1]))
    .filter((y) => y > 1900);
  return years.length ? Math.min(...years) : null;
};

/** CGDB and priority-index candidates, with the names and IGDB ids their Wikidata items carry. */
export async function loadContext(dir) {
  const state = await loadState(dir);
  const merged = new Map();
  for (const m of state.mergedGames || []) if (m.game?.qid) merged.set(m.into, [...(merged.get(m.into) || []), m.game.qid]);
  const cgdb = [];
  for (const game of state.games) {
    const entity = game.qid ? await loadEntity(dir, game.qid) : null;
    cgdb.push({
      source: "cgdb", id: game.id, qid: game.qid || null, title: game.title, year: game.release_year ?? null,
      platforms: game.platforms || [], readiness: game.readiness,
      names: [...(game.aliases || []), game.provenance?.prioritySignals?.enwikiTitle, game.provenance?.wikipedia?.resolvedTitle,
        entity?.sitelinks?.enwiki?.title, ...entityLabels(entity)].filter(Boolean),
      editions: (game.editions || []).map((e) => e.title).filter(Boolean),
      igdb: igdbIds(entity),
      // Records without identity are found by the IGDB id they were created for.
      legacyIgdb: game.qid ? [] : game.provenance?.legacy?.igdbIds || [],
      formerQids: [game.provenance?.identityRedirect?.from, ...(merged.get(game.id) || [])].filter(Boolean),
    });
  }
  const priority = await readJson(resolve(dir, "priority-index.json"), { games: [] });
  const inCatalog = new Set(state.games.map((g) => g.qid));
  const index = priority.games.filter((row) => !inCatalog.has(row.qid)).map((row) => ({
    source: "index", id: row.id, qid: row.qid, title: row.title, year: null, platforms: [],
    names: [...(row.aliases || []), row.signals?.enwikiTitle].filter(Boolean),
  }));
  return { state, priority, cgdb: buildIndex(cgdb), index: buildIndex(index) };
}

async function inputs(dir, options) {
  const base = resolve(dir, "legacy/export");
  const gamesFile = resolve(options.input || resolve(base, "prod-referenced-games.jsonl"));
  const gotyFile = resolve(options.goty || resolve(base, "prod-unlinked-goty.jsonl"));
  const games = await readJsonl(gamesFile);
  const goty = await readJsonl(gotyFile).catch((error) => { if (error.code === "ENOENT") return []; throw error; });
  const digest = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
  return {
    games, goty: gotyRows(goty),
    files: { games: { path: gamesFile, rows: games.length, sha256: await digest(gamesFile) },
      goty: { path: gotyFile, rows: goty.length, sha256: goty.length ? await digest(gotyFile) : null } },
  };
}

export async function match(dir, options = {}) {
  const context = await loadContext(dir);
  const { games, goty, files } = await inputs(dir, options);
  const cache = await readJson(resolve(dir, "legacy/identities.json"), { igdb: {}, titles: {}, entities: {} });
  const ctx = {
    cgdb: context.cgdb, index: context.index, overrides: await loadOverrides(options.overrides),
    identities: new Map(Object.entries(cache.igdb).map(([id, v]) => [id, { ...v, admissible: cache.entities[v.qid]?.admissible }])),
    titleIdentities: new Map(Object.entries(cache.titles).map(([key, v]) => [key, { ...v, admissible: cache.entities[v.qid]?.admissible }])),
  };
  const row = (input, kind) => ({
    key: kind === "game" ? `prod:${input.id}` : `igdb:${input.igdb_id}`,
    kind, productionId: input.id || null, igdbId: input.igdb_id == null ? null : String(input.igdb_id),
    title: input.title, titles: input.titles, year: input.release_year ?? null, platforms: input.platforms || [],
    refs: input.refs || Object.fromEntries((input.kinds || [input.kind]).map((k) => [k, 1])),
    ...matchRow(input, ctx),
  });
  const entries = [...games.map((g) => row(g, "game")), ...goty.map((g) => row(g, "goty-unlinked"))];
  // A performance nominee shares the game's IGDB id: show the title the identity confirms.
  for (const entry of entries.filter((e) => e.titles?.length > 1)) {
    const label = titleKey(entry.cgdbTitle || cache.entities[entry.qid]?.title || "");
    entry.title = entry.titles.find((t) => titleKey(t) === label) || entry.title;
  }
  const toAdd = [...new Map(entries.filter((e) => e.status === "add").map((e) => [e.qid, e])).values()]
    .map(({ qid, cgdbTitle, title, method, reason }) => ({ qid, title: cgdbTitle || title, method, reason,
      entity: cache.entities[qid] || null, admitted: Boolean(context.cgdb.byQid.get(qid)) }));
  const doubtful = entries.filter((e) => ["low", "medium"].includes(e.confidence) || ["review", "unresolved"].includes(e.status));
  const summary = {
    generatedAt: stamp(), inputs: files, catalog: { games: context.state.games.length },
    games: summarize(entries.filter((e) => e.kind === "game")),
    gotyUnlinked: summarize(entries.filter((e) => e.kind === "goty-unlinked")),
    toAdd: toAdd.length,
    targetsNotReady: entries.filter((e) => e.status === "matched" && !["ready", "legacy"].includes(e.readiness))
      .map((e) => ({ title: e.title, cgdbTitle: e.cgdbTitle, readiness: e.readiness })),
    editorial: entries.filter((e) => e.method === "editorial").map((e) => `${e.title} → ${e.cgdbTitle || e.qid || "legado"}: ${e.reason}`),
    doubtful: doubtful.map((e) => ({ title: e.title, year: e.year, status: e.status, method: e.method, confidence: e.confidence,
      cgdbTitle: e.cgdbTitle, reason: e.reason })),
    unresolved: entries.filter((e) => e.status === "unresolved" || e.status === "review").map((e) => `${e.title} (${e.year ?? "?"})`),
  };
  if (options.write !== false) {
    await mkdir(resolve(dir, "legacy"), { recursive: true });
    await atomic(resolve(dir, "legacy/mapping.json"), { generatedAt: summary.generatedAt, inputs: files,
      note: "Chave: prod:<uuid do jogo em produção> ou igdb:<id> (GOTY sem jogo). cgdbId nulo = ainda não existe no CGDB.",
      entries });
    await atomic(resolve(dir, "legacy/to-add.json"), { generatedAt: summary.generatedAt, games: toAdd });
    await atomic(resolve(dir, "legacy/summary.json"), summary);
  }
  return { entries, toAdd, summary };
}

// ------------------------------------------------------------------ resolve (network)

const SPARQL = "https://query.wikidata.org/sparql";
const wbget = (ids) => "https://www.wikidata.org/w/api.php?" + new URLSearchParams({
  action: "wbgetentities", format: "json", ids: ids.join("|"), props: "claims|labels|sitelinks", languages: "en|pt|mul", sitefilter: "enwiki",
});
function entityEvidence(entity) {
  const instanceOf = values(entity, "P31").map((v) => v?.id).filter(Boolean);
  const platforms = values(entity, "P400").map((v) => v?.id).filter(Boolean);
  return {
    // Many recent items carry only the language-neutral "mul" label.
    title: entity?.labels?.en?.value || entity?.labels?.mul?.value || entity?.labels?.pt?.value ||
      (entity?.sitelinks?.enwiki?.title || "").replace(/\s*\((?:\d{4} )?video game\)$/, "") || null,
    enwiki: entity?.sitelinks?.enwiki?.title || null,
    year: earliestYear(entity), instanceOf, platforms, igdb: igdbIds(entity),
    admissible: admissibleIdentity({ instanceOf, platforms }), checkedAt: stamp(),
  };
}

export async function resolveIdentities(dir, options = {}) {
  const file = resolve(dir, "legacy/identities.json");
  const cache = await readJson(file, { igdb: {}, titles: {}, entities: {} });
  const http = fetcher(dir);
  const save = () => atomic(file, cache);
  await mkdir(resolve(dir, "legacy"), { recursive: true });
  const stale = (entry) => !entry || (options.refresh && !entry.qid);

  // 1. IGDB numeric id → Wikidata item, for every row CGDB does not already know by id.
  let { entries } = await match(dir, { ...options, write: false });
  const ids = [...new Set(entries.filter((e) => e.igdbId && !["igdb-id", "legacy"].includes(e.method) && e.method !== "editorial")
    .map((e) => e.igdbId))].filter((id) => /^\d+$/.test(id) && stale(cache.igdb[id]));
  for (let i = 0; i < ids.length; i += 40) {
    const batch = ids.slice(i, i + 40);
    const query = `SELECT ?item ?id WHERE { VALUES ?id { ${batch.map((id) => `"${id}"`).join(" ")} }
      { ?item p:P5794/pq:P9043 ?id } UNION { ?item wdt:P9043 ?id } }`;
    const data = await http.json(`${SPARQL}?${new URLSearchParams({ format: "json", query })}`, { ttlDays: 1 });
    const found = new Map();
    for (const b of data.results?.bindings || []) {
      const qid = b.item.value.split("/").pop();
      found.set(b.id.value, [...new Set([...(found.get(b.id.value) || []), qid])]);
    }
    for (const id of batch) {
      const qids = found.get(id) || [];
      cache.igdb[id] = { qid: qids.length === 1 ? qids[0] : null, candidates: qids.length > 1 ? qids : undefined,
        via: "wikidata-sparql-P9043", checkedAt: stamp() };
    }
    await save();
  }

  // 2. Exact English Wikipedia article for titles still without identity.
  ({ entries } = await match(dir, { ...options, write: false }));
  const pending = entries.filter((e) => e.status === "unresolved" && e.title && stale(cache.titles[titleKey(e.title)]));
  const lookups = pending.flatMap((e) => [e.title, `${e.title} (video game)`, ...(e.year ? [`${e.title} (${e.year} video game)`] : [])]
    .map((article) => ({ entry: e, article })));
  const articles = new Map();
  for (let i = 0; i < lookups.length; i += 40) {
    const batch = lookups.slice(i, i + 40);
    const url = "https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", prop: "pageprops",
      ppprop: "wikibase_item|disambiguation", redirects: "1", titles: batch.map((l) => l.article).join("|") });
    const data = await http.json(url, { ttlDays: 7 });
    const redirect = new Map([...(data.query?.normalized || []), ...(data.query?.redirects || [])].map((r) => [r.from, r.to]));
    const pages = Object.values(data.query?.pages || {});
    for (const { article } of batch) {
      let title = article;
      for (let hop = 0; hop < 3 && redirect.has(title); hop++) title = redirect.get(title);
      const page = pages.find((p) => p.title === title);
      if (page?.pageprops?.wikibase_item && page.pageprops.disambiguation === undefined)
        articles.set(article, { article: title, qid: page.pageprops.wikibase_item });
    }
  }
  // 3. Entities for every identity found above and every override/add target not checked yet.
  ({ entries } = await match(dir, { ...options, write: false }));
  const qids = [...new Set([...Object.values(cache.igdb).map((v) => v.qid), ...[...articles.values()].map((a) => a.qid),
    ...entries.filter((e) => e.status === "add").map((e) => e.qid)].filter((q) => q && (!cache.entities[q] || options.refresh)))];
  // Full items are large (claims with references): ten per request.
  for (let i = 0; i < qids.length; i += 10) {
    const data = await http.json(wbget(qids.slice(i, i + 10)), { ttlDays: 1, cap: 16_000_000 });
    for (const [qid, entity] of Object.entries(data.entities || {})) cache.entities[qid] = entityEvidence(entity);
    await save();
  }
  for (const e of pending) {
    const key = titleKey(e.title);
    // The article must be this title (a redirect to the original is not the remaster's identity),
    // the item a game with platforms, and its first publication within a year of production's.
    const hit = [e.title, `${e.title} (video game)`, `${e.title} (${e.year} video game)`].map((a) => articles.get(a)).find((a) => {
      const entity = a && cache.entities[a.qid];
      return entity && entity.admissible && (titleKey(a.article) === key || titleKey(entity.title) === key) &&
        (!e.year || !entity.year || Math.abs(entity.year - e.year) <= 1);
    });
    cache.titles[key] = hit ? { qid: hit.qid, article: hit.article, title: cache.entities[hit.qid].title, via: "enwiki-title", checkedAt: stamp() }
      : { qid: null, via: "enwiki-title", checkedAt: stamp() };
  }
  await save();
  const result = await match(dir, options);
  return { igdbLookups: ids.length, titleLookups: pending.length, entities: qids.length, http: http.counters, summary: result.summary };
}

// ------------------------------------------------------------------ admit

/** Known identities enter the priority index (if absent) and get a collection request. */
export async function admit(dir, options = {}) {
  const run = async () => {
    const { toAdd } = await match(dir, options);
    const index = await readJson(resolve(dir, "priority-index.json"), null);
    if (!Array.isArray(index?.games)) throw new Error("priority_index_missing");
    const state = await loadState(dir);
    const known = new Map(index.games.map((row) => [row.qid, row]));
    const inCatalog = new Set(state.games.map((g) => g.qid));
    const pendingRequests = new Set((await readdir(resolve(dir, "requests")).catch(() => [])).filter((n) => n.endsWith(".json")));
    const report = { indexRows: [], requests: [], skipped: [] };
    for (const item of toAdd) {
      if (inCatalog.has(item.qid)) continue;
      const entity = item.entity;
      if (!known.has(item.qid)) {
        if (!entity?.admissible) { report.skipped.push(`${item.title} (${item.qid}): identidade não admissível ou não conferida`); continue; }
        // An editorial target is another game than the production row: never take that row's title.
        const title = entity.title || (item.method === "editorial" ? null : item.title);
        if (!title) { report.skipped.push(`${item.qid}: sem rótulo no Wikidata`); continue; }
        const row = { qid: item.qid, id: identity(item.qid), title, aliases: [],
          signals: { enwikiTitle: entity.enwiki || undefined }, lane: "legacy-reconcile", rank: index.games.length + 1, priority: 0,
          identitySource: `https://www.wikidata.org/wiki/${item.qid}`, identityCheckedAt: entity.checkedAt, legacyReconcile: item.method };
        index.games.push(row);
        known.set(item.qid, row);
        report.indexRows.push(`${row.title} (${row.qid})`);
      }
      const row = known.get(item.qid);
      if (!pendingRequests.has(`${row.id}.json`)) report.requests.push({ id: row.id, title: row.title });
    }
    if (options.execute && (report.indexRows.length || report.requests.length)) {
      if (report.indexRows.length) {
        await copyFile(resolve(dir, "priority-index.json"), resolve(dir, `priority-index.json.bak-${compactStamp()}`));
        await atomic(resolve(dir, "priority-index.json"), JSON.stringify(index));
      }
      await mkdir(resolve(dir, "requests"), { recursive: true });
      for (const { id } of report.requests)
        await atomic(resolve(dir, "requests", `${id}.json`), { schema: 1, gameId: id, requestedAt: stamp(), source: "legacy-reconcile" });
    }
    return { execute: Boolean(options.execute), indexRows: report.indexRows.length, requests: report.requests.length,
      skipped: report.skipped, sample: report.requests.slice(0, 10).map((r) => r.title) };
  };
  // The collector reads the index and the request outbox; it must not run meanwhile.
  return options.execute ? withWorkerLock(dir, run) : run();
}

// ------------------------------------------------------------------ legacy records

/**
 * A CGDB record for a real game the collector cannot make ready (no Wikidata identity yet,
 * unannounced titles). Kept out of search (readiness "legacy"); the app resolves it by id.
 */
export function legacyRecord(id, entry, source, cover) {
  return {
    id, qid: null, title: entry.title, priority: 0, aliases: [],
    description: source.description || "", platforms: source.platforms || [], genres: source.genres || [],
    release_year: Number.isInteger(source.release_year) ? source.release_year : null,
    duration_hours: null, average_rating: null,
    image_url: cover ? `/api/local-catalog/${id}/cover` : null,
    screenshot_urls: [], trailer_url: null, revision: 1, releases: [], issues: [], readiness: "legacy",
    provenance: {
      legacy: { source: "production-export", igdbIds: [String(entry.igdbId)], reason: entry.reason, createdAt: stamp() },
      ...(source.description ? { synopsis: LEGACY_SYNOPSIS } : {}),
      ...(cover ? { cover } : {}),
      releaseYear: "Produção (IGDB)",
    },
  };
}

const LEGACY_SYNOPSIS = { source: "igdb-legacy", method: "Descrição do jogo em produção (IGDB), sem reescrita" };

/**
 * IGDB is not a CGDB source (policy.sourceUrl refuses it). The one exception: the cover
 * production already shows for a legacy record, fetched once from the IGDB image CDN only.
 */
export function legacyCoverUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname !== "images.igdb.com" || url.port || url.username ||
      !/^\/igdb\/image\/upload\/t_[a-z0-9_]+\/[a-z0-9]+\.(?:jpg|png|webp)$/.test(url.pathname))
    throw new Error(`legacy_cover_url_refused: ${raw}`);
  return url;
}
async function fetchLegacyCover(raw, cap = 8_000_000) {
  const url = legacyCoverUrl(raw);
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => privateAddress(a.address))) throw new Error("Non-public address blocked");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000),
    headers: { "User-Agent": process.env.CATALOG_USER_AGENT || "ClubeCatalogMVP/1.0 (local catalog research)" } });
  if (!response.ok) throw new Error(`${url.hostname}: HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > cap) throw new Error(`Response exceeds ${cap} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** The production cover, downloaded once and stored through the single cover encoder. */
async function legacyCover(dir, id, url) {
  const decoder = sharp(await fetchLegacyCover(url), { limitInputPixels: 24_000_000 });
  const meta = await decoder.metadata();
  const { bytes, stored } = await encodeCover(decoder);
  await atomic(resolve(dir, "covers", `${id}.webp`), bytes);
  return { source: "igdb-legacy", url, kind: "Capa do jogo em produção (IGDB)", review: "legacy-production",
    width: meta.width, height: meta.height, ...stored, bytes: bytes.length };
}

/**
 * Two cases, both kept out of search and resolvable by id:
 *  - override `legacy: true` (a real game without a Wikidata identity): a new record;
 *  - a CGDB game production maps to that the collector left unready (no cover, no synopsis):
 *    only its missing fields come from production, marked igdb-legacy.
 */
export async function createLegacy(dir, options = {}) {
  const run = async () => {
    const { entries } = await match(dir, options);
    const { games, goty } = await inputs(dir, options);
    // Production shows a placeholder when IGDB has no summary; that is not a synopsis.
    const sources = new Map([...games, ...goty].map((g) => [String(g.igdb_id),
      { ...g, description: /^sem descri[cç][aã]o dispon[ií]vel\.?$/i.test(String(g.description || "").trim()) ? "" : g.description }]));
    const state = await loadState(dir);
    const byId = new Map(state.games.map((g) => [g.id, g]));
    const report = { execute: Boolean(options.execute), created: [], filled: [], failed: [], coverBytes: 0, backup: null };
    const backup = async () => {
      if (report.backup) return;
      report.backup = resolve(dir, `catalog.json.bak-${compactStamp()}`);
      await copyFile(resolve(dir, "catalog.json"), report.backup);
    };
    const cover = async (id, title, url) => {
      if (!url) return null;
      try {
        const stored = await legacyCover(dir, id, url);
        report.coverBytes += stored.bytes;
        return stored;
      } catch (error) { report.failed.push(`${title}: ${error.message}`); return null; }
    };
    const unique = (list) => [...new Map(list.map((e) => [e.igdbId, e])).values()];

    for (const entry of unique(entries.filter((e) => e.status === "legacy" && e.igdbId))) {
      const id = legacyId(createHash, entry.igdbId);
      if (byId.has(id)) continue;
      report.created.push(entry.title);
      if (!options.execute) continue;
      const source = sources.get(entry.igdbId) || {};
      await backup();
      const record = legacyRecord(id, entry, source, await cover(id, entry.title, source.image_url));
      migrateGame(record);
      state.games.push(record);
      byId.set(id, record);
    }

    const unready = entries.filter((e) => e.status === "matched" && e.igdbId && ["review", "collected"].includes(e.readiness));
    for (const entry of unique(unready)) {
      const game = byId.get(entry.cgdbId), source = sources.get(entry.igdbId) || {};
      if (!game || ["ready", "legacy"].includes(game.readiness)) continue;
      const fields = [!game.image_url && source.image_url && "cover", !game.description?.trim() && source.description && "description",
        !game.platforms?.length && source.platforms?.length && "platforms", !game.release_year && source.release_year && "release_year"].filter(Boolean);
      report.filled.push(`${game.title}: ${fields.join(", ") || "nenhum campo"}`);
      if (!options.execute || !fields.length) continue;
      await backup();
      if (fields.includes("cover")) {
        const stored = await cover(game.id, game.title, source.image_url);
        if (stored) { game.image_url = `/api/local-catalog/${game.id}/cover`; game.provenance.cover = stored; delete game.provenance.coverFile; }
      }
      if (fields.includes("description")) setCollectedSynopsis(game, source.description, LEGACY_SYNOPSIS);
      if (fields.includes("platforms")) game.platforms = source.platforms;
      if (fields.includes("release_year")) { game.release_year = source.release_year; game.provenance.releaseYear = "Produção (IGDB)"; }
      const filled = [...new Set([...(game.provenance.legacy?.fields || []), ...fields])];
      game.provenance.legacy = { source: "production-export", igdbIds: [entry.igdbId], fields: filled, createdAt: stamp(),
        reason: "O coletor não completou a ficha; os campos que faltavam vieram de produção" };
      game.readiness = readiness(game);
      game.revision = (Number(game.revision) || 1) + 1;
    }

    if (options.execute && report.backup) {
      state.stats.legacy = state.games.filter((g) => g.readiness === "legacy").length;
      await saveState(dir, state);
      await match(dir, options);
    }
    return report;
  };
  return options.execute ? withWorkerLock(dir, run) : run();
}

async function main() {
  const { positionals, values: flags } = parseArgs({ allowPositionals: true, options: {
    input: { type: "string" }, goty: { type: "string" }, overrides: { type: "string" },
    execute: { type: "boolean", default: false }, refresh: { type: "boolean", default: false },
  } });
  const dir = resolve(process.env.CATALOG_LOCAL_DIR || resolve(here, "../../.local/catalog-mvp"));
  await stat(resolve(dir, "catalog.json"));
  const command = positionals[0] || "match";
  let report;
  if (command === "match") report = (await match(dir, flags)).summary;
  else if (command === "resolve") report = await resolveIdentities(dir, flags);
  else if (command === "admit") report = await admit(dir, flags);
  else if (command === "legacy") report = await createLegacy(dir, flags);
  else throw new Error(`invalid_command:${command}`);
  console.log(JSON.stringify(report, null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
