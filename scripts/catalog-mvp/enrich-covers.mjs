// Portrait-cover discovery for games whose cover is landscape, square or missing.
// Free, key-less sources in order of preference:
//   1. Steam library capsule named by the store manifest (name-checked), then the
//      conventional library_600x900_2x path;
//   2. GOG box art, through the GOG ID recorded in Wikidata (P2725);
//   3. TheGamesDB front box art, same title + platform + year as the game;
//   4. lead image of the game's article in another Wikipedia (same QID), portrait only.
// Candidates are downloaded, decoded and encoded once (600×900, WebP 80) into
// <data>/enrich/covers/. Nothing here touches catalog.json: `enrich.mjs apply` publishes.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { archivePage, archiveSearch } from "./gallery.mjs";
import { encodeCover, orientation, portrait, steamCover, steamPortraitCover } from "./media.mjs";
import { compatibleTitle } from "./policy.mjs";
import {
  atomic, coverOrientation, fetcher, isBundle, loadEntity, pool, readJson, sameTitle, stripYear, values,
} from "./enrich-lib.mjs";

export const STAGED_COVERS = "enrich/covers.json";
const WIKIS = ["pt", "es", "it", "fr", "ja", "de", "ru", "ko", "zh", "fi", "sv", "pl", "nl", "tr", "ca", "uk", "cs", "hu"];
const NOT_A_COVER = /logo|icon|wordmark|symbol|screenshot|screen[ _-]?shot|title[ _-]?screen|gameplay|cabinet|arcade[ _-]?machine|photo|map|banner|\.svg$/i;
const COVER_HINT = /cover|box|capa|caratula|car%C3%A1tula|portada|copertina|jaquette|couverture|packshot|flyer|poster|cartel|boxart/i;

/** Steam appid: one non-deprecated Wikidata claim, else the store identity the collector verified. */
export function steamAppId(game, entity) {
  const ids = [...new Set(values(entity, "P1733"))].filter((id) => /^\d+$/.test(String(id)));
  if (ids.length === 1) return String(ids[0]);
  if (ids.length > 1) return null;
  const known = game.provenance?.steam?.appid;
  return /^\d+$/.test(String(known || "")) ? String(known) : null;
}
export function gogSlug(entity) {
  const slugs = [...new Set(values(entity, "P2725").map((v) => String(v).replace(/^game\//, "")))]
    .filter((slug) => /^[a-z0-9_]+$/.test(slug));
  return slugs.length === 1 ? slugs[0] : null;
}
/** Portrait lead image of a Wikipedia page, unless its file name says it is not box art. */
export function wikipediaCover(page, language) {
  const image = page?.original;
  const name = String(page?.pageimage || "");
  if (!image?.source || !portrait(image) || NOT_A_COVER.test(name)) return null;
  if (image.width < 240 || image.height < 320) return null;
  // Box art is non-free, so a Wikipedia keeps it as a local upload. A lead image hosted on
  // Commons is a free photo or screenshot (a cosplayer, a handheld, the developer's office)
  // unless its file name says it is a cover.
  if (/\/wikipedia\/commons\//.test(image.source) && !COVER_HINT.test(name)) return null;
  return {
    // Thumbnails keep huge scans within the download cap; small originals are used as they are.
    url: image.width > 1200 && page.thumbnail?.source ? page.thumbnail.source : image.source,
    source: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(String(page.title).replaceAll(" ", "_"))}`,
    kind: `Imagem principal da Wikipédia (${language})`,
    review: "candidate-rights-pending",
    fileName: name,
    hinted: COVER_HINT.test(name),
  };
}
export function tgdbFrontBoxart(html, id) {
  return [...new Set([...html.matchAll(/https:\/\/cdn\.thegamesdb\.net\/images\/original\/boxart\/front\/([^"'\s<>]+)/g)]
    .filter((m) => m[1].startsWith(`${id}-`)).map((m) => m[0]))];
}

export async function discoverCovers(dir, { limit = Infinity, ids, retry = false } = {}) {
  const state = await readJson(resolve(dir, "catalog.json"), null);
  const stagedPath = resolve(dir, STAGED_COVERS);
  const staged = await readJson(stagedPath, { schema: 1, games: {} });
  await mkdir(resolve(dir, "enrich/covers"), { recursive: true });
  const net = fetcher(dir);
  sharp.concurrency(1);
  sharp.cache(false);

  const wanted = state.games.filter((game) =>
    (!ids?.length || ids.includes(game.id)) && !isBundle(game) &&
    (game.image_url ? coverOrientation(game) !== "vertical" : Boolean(game.description || game.platforms?.length)));
  const targets = wanted.filter((game) => {
    const old = staged.games[game.id];
    return retry || !old || (old.currentUrl ?? null) !== (game.provenance?.cover?.url ?? null);
  }).slice(0, limit);
  const entities = new Map();
  for (const game of targets) entities.set(game.id, await loadEntity(dir, game.qid));
  for (const game of targets)
    staged.games[game.id] = { title: game.title, qid: game.qid, at: new Date().toISOString(),
      currentUrl: game.provenance?.cover?.url ?? null, currentOrientation: coverOrientation(game), tried: [],
      ...(staged.games[game.id]?.rejected ? { rejected: staged.games[game.id].rejected } : {}) };
  const pending = () => targets.filter((game) => !staged.games[game.id].candidate);
  const note = (game, source, outcome) => staged.games[game.id].tried.push({ source, outcome });
  let dirty = 0;
  const checkpoint = async (force = false) => {
    if (!force && ++dirty % 20) return;
    await atomic(stagedPath, staged);
  };

  /** Download, decode and stage one candidate. Returns true when accepted. */
  async function consider(game, candidate) {
    // Rejections recorded on the game, plus the ones a visual check left on the staged entry.
    const rejected = [...(game.provenance?.rejectedCovers || []), ...(staged.games[game.id].rejected || [])].some((old) => old.url === candidate.url);
    if (rejected || candidate.url === game.provenance?.cover?.url) { note(game, candidate.kind, "already-rejected-or-current"); return false; }
    try {
      const response = await net.get(candidate.url, { cap: 8_000_000, ttlDays: 0 });
      const decoder = sharp(response.bytes, { limitInputPixels: 24_000_000 });
      const meta = await decoder.metadata();
      const size = { width: meta.width, height: meta.height };
      if (!(meta.width >= 240 && meta.height >= 320)) { note(game, candidate.kind, `too-small:${meta.width}x${meta.height}`); return false; }
      // A game with no image accepts authentic box art in any shape; a replacement must be portrait.
      if (!portrait(size) && (game.image_url || !candidate.boxart)) { note(game, candidate.kind, `not-portrait:${meta.width}x${meta.height}`); return false; }
      const { bytes, stored } = await encodeCover(decoder);
      const file = `enrich/covers/${game.id}.webp`;
      await atomic(resolve(dir, file), bytes);
      const { boxart, hinted, fileName, ...provenance } = candidate;
      staged.games[game.id].candidate = { ...provenance, ...(fileName ? { fileName } : {}), width: meta.width, height: meta.height,
        ...stored, originalBytes: response.bytes.length, bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"), file, discoveredAt: new Date().toISOString() };
      note(game, candidate.kind, `accepted:${orientation(size)}`);
      return true;
    } catch (error) { note(game, candidate.kind, `error:${error.message}`); return false; }
    finally { await checkpoint(); }
  }

  // 1. Steam, 40 appids per manifest request.
  const steam = pending().map((game) => [game, steamAppId(game, entities.get(game.id))]).filter(([, id]) => id);
  for (let i = 0; i < steam.length; i += 40) {
    const chunk = steam.slice(i, i + 40);
    let items = null;
    try {
      const data = await net.json("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" +
        encodeURIComponent(JSON.stringify({ ids: chunk.map(([, id]) => ({ appid: Number(id) })),
          context: { language: "english", country_code: "US" }, data_request: { include_assets: true } })), { ttlDays: 7 });
      items = data.response?.store_items || [];
    } catch (error) { for (const [game] of chunk) note(game, "Steam manifest", `error:${error.message}`); }
    await pool(chunk, 4, async ([game, id]) => {
      const item = items?.find((entry) => entry.appid === Number(id));
      const named = item?.success === 1 && item.name ? compatibleTitle(game.title, item.name, game.aliases) : null;
      if (named === false) { note(game, "Steam manifest", `identity-mismatch:${item.name}`); return; }
      const candidate = item ? steamCover(item, game, id) : null;
      if (candidate && await consider(game, candidate)) return;
      // Manifest unavailable or without a capsule: the conventional path, Wikidata identity only.
      await consider(game, steamPortraitCover(id));
    });
  }
  await checkpoint(true);

  // 2. GOG box art.
  await pool(pending().map((game) => [game, gogSlug(entities.get(game.id))]).filter(([, slug]) => slug), 2, async ([game, slug]) => {
    try {
      const product = await gogProduct(net, slug);
      if (!product) { note(game, "GOG", "product-not-found"); return; }
      if (!sameTitle(game, product.title) && !compatibleTitle(game.title, product.title, game.aliases)) { note(game, "GOG", `identity-mismatch:${product.title}`); return; }
      if (!product.boxArt) { note(game, "GOG", "no-box-art"); return; }
      await consider(game, { url: product.boxArt, source: `https://www.gog.com/en/game/${slug}`, kind: "Capa vertical da GOG", review: "automatic-current-store" });
    } catch (error) { note(game, "GOG", `error:${error.message}`); }
  });
  await checkpoint(true);

  // 3. TheGamesDB front box art (exact title, platform and year).
  await pool(pending(), 1, async (game) => {
    try {
      const search = await net.get(`https://thegamesdb.net/search.php?name=${encodeURIComponent(stripYear(game.title))}`, { cap: 2_000_000 });
      const matches = archiveSearch(search.bytes.toString(), game, "tgdb").slice(0, 3);
      if (!matches.length) { note(game, "TheGamesDB", "no-identity-match"); return; }
      for (const match of matches) {
        const page = await net.get(match.url, { cap: 2_000_000 });
        const html = page.bytes.toString();
        if (!archivePage(html, game, match.url, "tgdb", match)) { note(game, "TheGamesDB", `edition-mismatch:${match.id}`); continue; }
        for (const url of tgdbFrontBoxart(html, match.id).slice(0, 2))
          if (await consider(game, { url, source: match.url, kind: `Capa frontal TheGamesDB (${match.platform})`, review: "archive-identity-matched", boxart: true })) return;
      }
    } catch (error) { note(game, "TheGamesDB", `error:${error.message}`); }
    finally { await checkpoint(); }
  });
  await checkpoint(true);

  // 4. Other-language Wikipedias, 50 titles per request.
  const remaining = pending();
  const found = new Map();
  for (const language of WIKIS) {
    const rows = remaining.map((game) => [game, entities.get(game.id)?.sitelinks?.[`${language}wiki`]?.title]).filter(([, title]) => title);
    for (let i = 0; i < rows.length; i += 50) {
      const chunk = rows.slice(i, i + 50);
      try {
        const data = await net.json(`https://${language}.wikipedia.org/w/api.php?` + new URLSearchParams({
          action: "query", format: "json", redirects: "1", prop: "pageimages|pageprops", ppprop: "wikibase_item",
          piprop: "original|thumbnail|name", pithumbsize: "600", pilicense: "any", pilimit: "50", titles: chunk.map(([, title]) => title).join("|") }), { ttlDays: 14 });
        for (const page of Object.values(data.query?.pages || {})) {
          const game = chunk.find(([entry]) => entry.qid === page.pageprops?.wikibase_item)?.[0];
          const candidate = game && wikipediaCover(page, language);
          if (candidate) found.set(game.id, [...(found.get(game.id) || []), candidate]);
        }
      } catch (error) { for (const [game] of chunk) note(game, `Wikipedia ${language}`, `error:${error.message}`); }
    }
  }
  await pool(remaining, 3, async (game) => {
    // File names that say "cover/box" first; the language order is the tie-break.
    const candidates = (found.get(game.id) || []).sort((a, b) => Number(b.hinted) - Number(a.hinted));
    if (!candidates.length) note(game, "Wikipedias", "no-portrait-lead-image");
    for (const candidate of candidates.slice(0, 3)) if (await consider(game, candidate)) return;
  });
  await checkpoint(true);

  const all = Object.values(staged.games);
  return { command: "covers", targets: targets.length, wanted: wanted.length, stagedCandidates: all.filter((g) => g.candidate).length,
    bySource: all.filter((g) => g.candidate).reduce((sum, g) => ({ ...sum, [g.candidate.kind.replace(/ \(.*/, "")]: (sum[g.candidate.kind.replace(/ \(.*/, "")] || 0) + 1 }), {}),
    network: net.counters };
}

/** GOG product (title, box art, YouTube videos) for a store slug. Shared with the trailer pass. */
export async function gogProduct(net, slug) {
  // The store page is the only public slug → product ID mapping. It is large, so only
  // the resulting ID is kept (cache/enrich/gog-slugs.json).
  const file = resolve(net.cacheDir, "gog-slugs.json");
  const known = await readJson(file, {});
  let mapping = known[slug];
  if (mapping === undefined) {
    mapping = await net.get(`https://www.gog.com/en/game/${slug}`, { cap: 4_000_000, ttlDays: 0 })
      .then((page) => /card-product="(\d+)"/.exec(page.bytes.toString())?.[1] || null);
    await mkdir(net.cacheDir, { recursive: true });
    await atomic(file, { ...(await readJson(file, {})), [slug]: mapping });
  }
  if (!mapping) return null;
  const data = await net.json(`https://api.gog.com/v2/games/${mapping}`, { ttlDays: 14 });
  return {
    id: mapping,
    title: data._embedded?.product?.title || "",
    boxArt: data._links?.boxArtImage?.href || null,
    videos: (data._embedded?.videos || []).filter((video) => video.provider === "youtube" && /^[\w-]{11}$/.test(video.videoId || "")).map((video) => video.videoId),
  };
}

/**
 * Visual check verdict: drop the staged candidate of a game and remember why. `apply` copies
 * the rejection to `provenance.rejectedCovers`, so no later pass selects that URL again.
 */
export async function rejectStagedCover(dir, gameId, reason) {
  const stagedPath = resolve(dir, STAGED_COVERS);
  const staged = await readJson(stagedPath, { schema: 1, games: {} });
  const entry = staged.games[gameId];
  if (!entry?.candidate) return false;
  (entry.rejected ||= []).push({ url: entry.candidate.url, source: entry.candidate.source, kind: entry.candidate.kind, reason, at: new Date().toISOString() });
  entry.tried.push({ source: entry.candidate.kind, outcome: `rejected:${reason}` });
  delete entry.candidate;
  await atomic(stagedPath, staged);
  return true;
}
