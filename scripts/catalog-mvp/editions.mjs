// Paired releases ("Pokémon Ruby and Sapphire") stay ONE catalog entry and gain
// `editions: [{ title, cover }]`, which GameCover renders as a multi-pack.
//
// Detection needs no model: Wikidata classes the pair item as "paired versions of a video
// game" (or the two Pokémon subclasses) and lists each edition under P527 "has part(s)".
// Each edition's box art comes from the TheGamesDB record with that edition's exact title,
// on one of the game's platforms, within two years of its release.
import { createHash } from "node:crypto";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { archivePage, archiveSearch } from "./gallery.mjs";
import { encodeCover } from "./media.mjs";
import { tgdbFrontBoxart } from "./enrich-covers.mjs";
import { atomic, fetcher, gameYear, loadEntity, readJson, values } from "./enrich-lib.mjs";

export const STAGED_EDITIONS = "enrich/editions.json";
/** Pokémon paired versions, their paired remakes, paired versions of a video game. */
export const PAIRED_CLASSES = new Set(["Q116774927", "Q116774997", "Q116809654"]);
const VIDEO_GAME = "Q7889";
export const MAX_EDITIONS = 5;
const sha = /^[a-f0-9]{64}$/;
// Served by the cover route itself (?edition=), so every rule written for covers
// (proxy allowlist, rate-limit exemption) already applies to edition covers.
export const editionUrl = (gameId, hash) => `/api/local-catalog/${gameId}/cover?edition=${hash}`;

/** QIDs of the editions of a paired release, or [] when the item is not one. */
export function pairedParts(entity) {
  if (!values(entity, "P31").some((v) => PAIRED_CLASSES.has(v?.id))) return [];
  return [...new Set(values(entity, "P527").map((v) => v?.id).filter((id) => /^Q\d+$/.test(id || "")))];
}
/** Stand-in identity used to match one edition against an archive record. */
export function editionIdentity(game, title) {
  // Archives append "Version": "Pokémon Ruby Version", "Pokémon Black Version 2".
  const numbered = /^(.*\S)\s+(\d+)$/.exec(title);
  return { title, aliases: [`${title} Version`, `${title} Edition`, ...(numbered ? [`${numbered[1]} Version ${numbered[2]}`] : [])], platforms: game.platforms || [],
    release_year: gameYear(game), releases: game.releases || [] };
}
/** The app-facing list: 2 to 5 editions that all have a local cover. */
export function validEditionList(editions, gameId) {
  const prefix = `/api/local-catalog/${gameId}/cover?edition=`;
  const list = (Array.isArray(editions) ? editions : []).filter((edition) =>
    typeof edition?.title === "string" && edition.title.trim() && typeof edition.cover === "string" &&
    edition.cover.startsWith(prefix) && sha.test(edition.cover.slice(prefix.length)));
  return list.length >= 2 ? list.slice(0, MAX_EDITIONS) : [];
}

export async function discoverEditions(dir, { ids, retry = false } = {}) {
  const state = await readJson(resolve(dir, "catalog.json"), null);
  const stagedPath = resolve(dir, STAGED_EDITIONS);
  const staged = await readJson(stagedPath, { schema: 1, games: {} });
  const net = fetcher(dir);
  sharp.concurrency(1);
  sharp.cache(false);
  const known = new Set(state.games.map((game) => game.qid));
  const bundles = [];
  for (const game of state.games) {
    if (ids?.length && !ids.includes(game.id)) continue;
    const parts = pairedParts(await loadEntity(dir, game.qid));
    if (parts.length >= 2) bundles.push({ game, parts });
  }
  // Labels and classes of every edition item, 50 per request.
  const wanted = [...new Set(bundles.flatMap((bundle) => bundle.parts))];
  const items = {};
  for (let i = 0; i < wanted.length; i += 50) {
    const data = await net.json("https://www.wikidata.org/w/api.php?" + new URLSearchParams({ action: "wbgetentities", format: "json",
      ids: wanted.slice(i, i + 50).join("|"), props: "labels|claims", languages: "en|pt|mul" }), { ttlDays: 0 });
    if (!data.entities) throw new Error(`Wikidata: ${data.error?.info || "no entities"}`);
    Object.assign(items, data.entities);
  }
  /** Front box art of every archive record that matches one edition, best region first. */
  async function boxarts(game, title) {
    const identity = editionIdentity(game, title), found = [], notes = [];
    // The archive search is literal: "Pokémon Black 2" does not find "Pokémon Black Version 2".
    for (const query of [title, ...identity.aliases]) {
      const search = await net.get(`https://thegamesdb.net/search.php?name=${encodeURIComponent(query)}`, { cap: 2_000_000 });
      const matches = archiveSearch(search.bytes.toString(), identity, "tgdb").slice(0, 4);
      for (const match of matches) {
        const page = await net.get(match.url, { cap: 2_000_000 });
        const html = page.bytes.toString();
        if (!archivePage(html, identity, match.url, "tgdb", match)) { notes.push(`TheGamesDB:edition-mismatch:${match.id}`); continue; }
        const url = tgdbFrontBoxart(html, match.id)[0];
        if (url) found.push({ url, source: match.url, kind: `Capa frontal TheGamesDB (${match.platform})`, review: "archive-identity-matched", archiveTitle: match.title });
      }
      if (found.length) break;
    }
    if (!found.length) notes.push("TheGamesDB:no-identity-match");
    return { found, notes };
  }
  async function fetchCover(game, option) {
    const response = await net.get(option.url, { cap: 8_000_000, ttlDays: 0 });
    const decoder = sharp(response.bytes, { limitInputPixels: 24_000_000 });
    const meta = await decoder.metadata();
    if (!(meta.width >= 240 && meta.height >= 240)) throw new Error(`too-small:${meta.width}x${meta.height}`);
    const { bytes, stored } = await encodeCover(decoder);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const file = `enrich/editions/${game.id}/${hash}.webp`;
    await mkdir(resolve(dir, "enrich/editions", game.id), { recursive: true });
    await atomic(resolve(dir, file), bytes);
    return { ...option, width: meta.width, height: meta.height, ...stored, bytes: bytes.length, sha256: hash, file };
  }
  const aspect = (candidate) => candidate.width / candidate.height;
  for (const { game, parts } of bundles) {
    const old = staged.games[game.id];
    if (old && !retry && old.editions?.length && old.editions.every((edition) => edition.candidate)) continue;
    const record = staged.games[game.id] = { title: game.title, qid: game.qid, at: new Date().toISOString(), editions: [] };
    for (const qid of parts) {
      const item = items[qid];
      const title = item?.labels?.en?.value || item?.labels?.mul?.value || item?.labels?.pt?.value;
      // DLC and expansion passes are parts too; a part that has its own catalog entry is a separate game.
      if (!title || !values(item, "P31").some((v) => v?.id === VIDEO_GAME) || known.has(qid)) continue;
      const edition = { qid, title, tried: [], options: [] };
      record.editions.push(edition);
      try {
        const { found, notes } = await boxarts(game, title);
        edition.options = found; edition.tried.push(...notes);
        for (const option of found) {
          try { edition.candidate = await fetchCover(game, option); break; }
          catch (error) { edition.tried.push(`error:${error.message}`); }
        }
      } catch (error) { edition.tried.push(`error:${error.message}`); }
    }
    // Editions of one release share a box format. An outlier (a hardware bundle box, another
    // region's sleeve) is replaced by the next matching record with the common shape.
    const covered = record.editions.filter((edition) => edition.candidate);
    for (const edition of covered) {
      const others = covered.filter((other) => other !== edition).map((other) => aspect(other.candidate)).sort((a, b) => a - b);
      const reference = others[Math.floor(others.length / 2)];
      const off = (candidate) => Math.abs(aspect(candidate) / reference - 1);
      if (!reference || off(edition.candidate) <= 0.12) continue;
      for (const option of edition.options.filter((entry) => entry.url !== edition.candidate.url)) {
        try {
          const alternative = await fetchCover(game, option);
          if (off(alternative) <= 0.12) { edition.tried.push(`replaced-outlier:${edition.candidate.url}`); edition.candidate = alternative; break; }
        } catch (error) { edition.tried.push(`error:${error.message}`); }
      }
    }
    for (const edition of record.editions) delete edition.options;
    await atomic(stagedPath, staged);
  }
  await atomic(stagedPath, staged);
  const all = Object.values(staged.games);
  return { command: "editions", bundles: bundles.length,
    complete: all.filter((g) => g.editions.length >= 2 && g.editions.every((e) => e.candidate)).length,
    partial: all.filter((g) => g.editions.some((e) => !e.candidate)).map((g) => ({ title: g.title, missing: g.editions.filter((e) => !e.candidate).map((e) => e.title) })),
    network: net.counters };
}

/**
 * Publish a staged bundle onto `game` (inside the worker lock). At least two editions need
 * a cover; a later third edition without box art is recorded in `editionsMissing`.
 */
export async function applyEditions(dir, game, staged, { execute, at }) {
  const ready = (staged.editions || []).filter((edition) => edition.candidate).slice(0, MAX_EDITIONS);
  if (ready.length < 2) return false;
  const missing = (staged.editions || []).filter((edition) => !edition.candidate).map((edition) => edition.title);
  const next = ready.map((edition) => ({ title: edition.title, cover: editionUrl(game.id, edition.candidate.sha256) }));
  if (JSON.stringify(game.editions || []) === JSON.stringify(next)) return false;
  if (execute) {
    await mkdir(resolve(dir, "editions", game.id), { recursive: true });
    for (const edition of ready) {
      const target = resolve(dir, "editions", game.id, `${edition.candidate.sha256}.webp`);
      if (!(await stat(target).then(() => true, () => false))) await copyFile(resolve(dir, edition.candidate.file), target);
    }
  }
  game.editions = next;
  if (missing.length) game.provenance.editionsMissing = missing; else delete game.provenance.editionsMissing;
  game.provenance.editions = ready.map((edition) => {
    const { file, ...candidate } = edition.candidate;
    return { qid: edition.qid, title: edition.title, ...candidate, localUrl: editionUrl(game.id, candidate.sha256), refinedAt: at };
  });
  return true;
}
