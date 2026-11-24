// Pure helpers and the shared data-dir plumbing of the bulk enrichment passes (enrich.mjs).
// Nothing here calls a model; network access goes through `fetcher`, which keeps the
// collector's SSRF guard, a per-host pace and a persistent response cache.
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { normalize, values } from "../catalog-pilot/model.mjs";
import { orientation, portrait } from "./media.mjs";
import { markDerivedYear, privateAddress, readiness, releaseYear, RELEASE_YEAR_BASIS, sourceUrl } from "./policy.mjs";
import { YOUTUBE_HOST, blockedHere, parseProxyOembed, proxyOembedUrl } from "./youtube.mjs";

export const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
};
export const atomic = async (file, data) => {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 1));
  await rename(temporary, file);
};

/** The collector's single-writer lock. Never removes a lock it did not create. */
export async function withWorkerLock(dir, fn) {
  const lock = resolve(dir, "worker.lock");
  let handle;
  try { handle = await open(lock, "wx"); }
  catch (error) {
    if (error.code === "EEXIST") throw new Error("worker_lock_exists: another catalog writer is running");
    throw error;
  }
  await handle.writeFile(String(process.pid));
  await handle.close();
  try { return await fn(); } finally { await unlink(lock).catch(() => {}); }
}

export async function loadEntity(dir, qid) {
  if (!/^Q\d+$/.test(String(qid))) return null;
  const raw = await readJson(resolve(dir, "cache/entities", `${qid}.json`), null);
  return raw?.entities?.[qid] || raw;
}

// ------------------------------------------------------------------ measures

export const coverOrientation = (game) => {
  if (!game.image_url) return "missing";
  // The measured file (optimize-media) first, then the encoder's record, then the source size.
  const cover = game.provenance?.cover || {}, file = game.provenance?.coverFile;
  if (file?.width) return orientation(file);
  return orientation(cover.storedWidth ? { width: cover.storedWidth, height: cover.storedHeight } : cover);
};
export const validEditions = (game) =>
  (Array.isArray(game.editions) ? game.editions : []).filter((e) => e?.title && e?.cover);
export const isBundle = (game) => validEditions(game).length >= 2;
/** "Complete" for the app: ready, portrait art (or a bundle of covers), platforms and year. */
export const complete = (game) =>
  game.readiness === "ready" && (coverOrientation(game) === "vertical" || isBundle(game)) &&
  game.platforms?.length > 0 && Number.isInteger(game.release_year);

export function coverage(games) {
  const ready = games.filter((game) => game.readiness === "ready");
  const count = (list, test) => list.filter(test).length;
  return {
    admitted: games.length,
    ready: ready.length,
    readyVerticalCover: count(ready, (g) => coverOrientation(g) === "vertical"),
    readyHorizontalCover: count(ready, (g) => coverOrientation(g) === "horizontal"),
    readySquareCover: count(ready, (g) => coverOrientation(g) === "square"),
    readyWithYear: count(ready, (g) => Number.isInteger(g.release_year)),
    readyWithTrailer: count(ready, (g) => Boolean(g.trailer_url)),
    readyBundles: count(ready, isBundle),
    complete: count(games, complete),
    completeWithTrailer: count(games, (g) => complete(g) && Boolean(g.trailer_url)),
    allVerticalCover: count(games, (g) => coverOrientation(g) === "vertical"),
    allTrailers: count(games, (g) => Boolean(g.trailer_url)),
  };
}

async function folderBytes(folder, filter = () => true) {
  let bytes = 0, files = 0;
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) { const inner = await folderBytes(path, filter); bytes += inner.bytes; files += inner.files; }
    else if (entry.isFile() && filter(entry.name)) { bytes += (await stat(path)).size; files++; }
  }
  return { bytes, files };
}
export async function mediaBytes(dir) {
  const active = (name) => /^[a-f0-9-]{36}\.webp$/.test(name);
  return {
    activeCovers: await folderBytes(resolve(dir, "covers"), active),
    coverHistory: await folderBytes(resolve(dir, "covers"), (name) => name.endsWith(".webp") && !active(name)),
    editionCovers: await folderBytes(resolve(dir, "editions")),
    screenshots: await folderBytes(resolve(dir, "screenshots")),
  };
}

// ------------------------------------------------------------------ years

/** Fill `release_year` from the release rows already stored on the game. Offline. */
export function fillYear(game) {
  const derived = releaseYear(game.releases || []);
  if (!derived) return false;
  if (derived.basis !== "full-release" && game.release_year) return false;
  if (game.release_year === derived.year) return false;
  const previous = game.release_year ?? null;
  game.release_year = derived.year;
  game.provenance.releaseYear = RELEASE_YEAR_BASIS[derived.basis];
  markDerivedYear(game.provenance, derived, previous);
  return true;
}
/** Games filled before the marker existed: the earliest-publication basis implies no previous year. */
export function backfillDerivedYear(game) {
  if (game.provenance?.releaseYearDerived || !Number.isInteger(game.release_year) ||
      game.provenance?.releaseYear !== RELEASE_YEAR_BASIS["earliest-publication"]) return false;
  markDerivedYear(game.provenance, { year: game.release_year, basis: "earliest-publication" }, null);
  return true;
}

// ------------------------------------------------------------------ titles

const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16 };
/** Normalized title where multi-letter roman numerals and digits compare equal. */
export const titleKey = (text) =>
  normalize(text).replace(/\b(ii|iii|iv|vi|vii|viii|ix|xi|xii|xiii|xiv|xv|xvi)\b/g, (m) => String(ROMAN[m]));
export const stripYear = (title) => String(title || "").replace(/\s*\(\d{4}[^)]*\)\s*$/, "").replace(/\s*\((?:video ?game|jogo eletrônico|jogo)\)\s*$/i, "");
export const gameNames = (game) => [...new Set([game.title, ...(game.aliases || [])].map(stripYear).filter(Boolean))];
/** Exact title identity (after normalization); aliases much shorter than the title are ignored. */
export function sameTitle(game, candidate) {
  const key = titleKey(stripYear(candidate)), main = titleKey(stripYear(game.title));
  if (!key) return false;
  return gameNames(game).some((name) => titleKey(name) === key && titleKey(name).length >= main.length * 0.8);
}
export function gameYear(game) {
  if (Number.isInteger(game.release_year)) return game.release_year;
  return releaseYear(game.releases || [])?.year ?? null;
}

// ------------------------------------------------------------------ network

const UA = process.env.CATALOG_USER_AGENT ||
  "ClubeCatalogMVP/1.0 (https://github.com/prisma-web/Clube-do-Jogo; local catalog research)";
const PACE = [
  [/(^|\.)wikipedia\.org$|(^|\.)wikidata\.org$|(^|\.)wikimedia\.org$/, 350],
  [/(^|\.)steampowered\.com$/, 1600],
  [/(^|\.)steamstatic\.com$/, 60],
  [/(^|\.)noembed\.com$/, 400],
  [/(^|\.)ytimg\.com$/, 80],
  [/(^|\.)gog\.com$|(^|\.)gog-statics\.com$/, 500],
  [/(^|\.)thegamesdb\.net$/, 1200],
  [/(^|\.)launchbox-app\.com$/, 1200],
];
const pace = (host) => PACE.find(([pattern]) => pattern.test(host))?.[1] ?? 1000;

/**
 * Guarded GET with a per-host pace, three redirects, a byte cap and an on-disk cache.
 * `ttlDays: 0` skips the cache (binary images). Errors are cached for a day as well so
 * a resumed pass does not hammer a source that already answered 404.
 */
export function fetcher(dir, { counters = { requests: 0, bytes: 0, cacheHits: 0 } } = {}) {
  const cacheDir = resolve(dir, "cache/enrich");
  const next = new Map();
  const cooldown = new Map();
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  async function raw(input, cap, redirects = 0) {
    const url = sourceUrl(input), host = url.hostname;
    const youtube = YOUTUBE_HOST.test(host);
    const addresses = await lookup(host, { all: true, ...(youtube ? { family: 4 } : {}) });
    if (youtube && blockedHere(addresses)) {
      const proxy = proxyOembedUrl(url.href);
      if (!proxy) throw new Error(`${host}: blocked on this machine`);
      const proxied = await raw(proxy, cap, redirects);
      return { bytes: Buffer.from(JSON.stringify(parseProxyOembed(proxied.bytes))), url: url.href, type: "application/json" };
    }
    if (!addresses.length || addresses.some((a) => privateAddress(a.address))) throw new Error("Non-public address blocked");
    if ((cooldown.get(host) || 0) > Date.now() + 120_000) throw new Error(`${host}: cooldown`);
    // Reserve the slot synchronously so concurrent callers queue behind each other.
    const start = Math.max(Date.now(), next.get(host) || 0, cooldown.get(host) || 0);
    next.set(host, start + pace(host));
    if (start > Date.now()) await wait(start - Date.now());
    counters.requests++;
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.8" } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      if (redirects >= 3) throw new Error("Too many redirects");
      return raw(new URL(response.headers.get("location"), url).href, cap, redirects + 1);
    }
    if (!response.ok) {
      await response.body?.cancel();
      if ([429, 503].includes(response.status)) {
        const retry = Number(response.headers.get("retry-after"));
        cooldown.set(host, Date.now() + Math.min(600_000, (Number.isFinite(retry) && retry > 0 ? retry : 60) * 1000));
      }
      throw new Error(`${host}: HTTP ${response.status}`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length; counters.bytes += chunk.length;
      if (size > cap) throw new Error(`Response exceeds ${cap} bytes`);
      chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks), url: url.href, type: response.headers.get("content-type") || "" };
  }
  async function get(input, { cap = 4_000_000, ttlDays = 30, retries = 1 } = {}) {
    const file = resolve(cacheDir, createHash("sha256").update(String(input)).digest("hex") + ".json.gz");
    if (ttlDays > 0) {
      const cached = await readFile(file).then((bytes) => JSON.parse(gunzipSync(bytes).toString()), () => null);
      if (cached && Date.now() - cached.at < (cached.error ? 1 : ttlDays) * 86_400_000) {
        counters.cacheHits++;
        if (cached.error) throw new Error(cached.error);
        return { bytes: Buffer.from(cached.body, "base64"), url: cached.url, cached: true };
      }
    }
    let failure;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const result = await raw(input, cap);
        if (ttlDays > 0) {
          await mkdir(cacheDir, { recursive: true });
          await atomic(file, gzipSync(JSON.stringify({ at: Date.now(), url: result.url, body: result.bytes.toString("base64") })));
        }
        return result;
      } catch (error) {
        failure = error;
        if (!/HTTP (429|5\d\d)|timeout|aborted|fetch failed|ECONNRESET/i.test(error.message)) break;
        await wait(2000 * (attempt + 1));
      }
    }
    // Definitive answers only (404, identity of the response); transient failures retry next run.
    if (ttlDays > 0 && /HTTP (400|401|403|404|410)|oEmbed/.test(failure.message)) {
      await mkdir(cacheDir, { recursive: true });
      await atomic(file, gzipSync(JSON.stringify({ at: Date.now(), error: failure.message })));
    }
    throw failure;
  }
  const json = async (url, options) => JSON.parse((await get(url, options)).bytes.toString());
  return { get, json, counters, cacheDir };
}

/** Run `worker` over `items` with a fixed number of concurrent slots. */
export async function pool(items, size, worker) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (index < items.length) { const current = index++; await worker(items[current], current); }
  }));
}

export { normalize, values, portrait, orientation, readiness };
