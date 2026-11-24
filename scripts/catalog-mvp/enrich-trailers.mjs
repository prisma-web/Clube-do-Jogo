// Trailer discovery for games without one. No search engine and no YouTube API key:
//   1. candidates the collector already probed and rejected (their titles are stored in
//      provenance.mediaRefinement.candidates), re-read with the current title policy;
//   2. Wikidata P1651 (YouTube video ID) on the game's item;
//   3. YouTube videos listed by the GOG store for the game's GOG ID (Wikidata P2725);
//   4. the trailer link on the matching TheGamesDB record (title + platform + year),
//      for games the collector's archive pass has not visited yet;
//   5. trailers a Refino LLM review proposed but that were never published (decision left
//      "incomplete", or refused by the stricter title policy of the time).
// Each ID is confirmed through oEmbed (title and channel) and scored by trailerScore.
// Where youtube.com is blocked the same oEmbed document is read through noembed.com.
// Results are staged in <data>/enrich/trailers.json; `enrich.mjs apply` publishes them.
import { mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { archivePage, archiveSearch } from "./gallery.mjs";
import { MEDIA_VERSION, trailerScore } from "./media.mjs";
import { compatibleTitle } from "./policy.mjs";
import { oembedUrl, watchUrl, youtubeId } from "./youtube.mjs";
import { gogProduct, gogSlug } from "./enrich-covers.mjs";
import { atomic, fetcher, loadEntity, pool, readJson, sameTitle, stripYear, values } from "./enrich-lib.mjs";

export const STAGED_TRAILERS = "enrich/trailers.json";
const validId = (id) => /^[\w-]{11}$/.test(String(id || ""));

/** Latest reviewed trailer proposal per game, from the immutable review sidecars. */
export async function reviewedProposals(dir) {
  const folder = resolve(dir, "review"), proposals = new Map();
  const files = (await readdir(folder).catch(() => [])).filter((name) => /^decisions-\d+-.*\.json$/.test(name)).sort();
  for (const file of files) {
    const payload = await readJson(resolve(folder, file), null);
    for (const decision of payload?.decisions || []) {
      const id = youtubeId(decision?.proposals?.trailer?.url || "");
      if (decision?.gameId && id) proposals.set(decision.gameId, { id, source: `review/${file}`, reviewer: decision.reviewer?.model || decision.reviewer?.name || "" });
    }
  }
  // Bounded LLM search (trailer-llm.mjs): newer than the review sidecars.
  const searched = (await readJson(resolve(dir, "enrich/trailer-proposals.json"), { games: {} })).games;
  for (const [gameId, entry] of Object.entries(searched))
    if (entry?.id) proposals.set(gameId, { id: entry.id, source: entry.run, reviewer: entry.reviewer || "" });
  return proposals;
}

export async function discoverTrailers(dir, { limit = Infinity, ids, retry = false } = {}) {
  const state = await readJson(resolve(dir, "catalog.json"), null);
  const stagedPath = resolve(dir, STAGED_TRAILERS);
  const staged = await readJson(stagedPath, { schema: 1, games: {} });
  await mkdir(resolve(dir, "enrich"), { recursive: true });
  const net = fetcher(dir);
  const proposed = await reviewedProposals(dir);
  // A game is probed once, and again when a reviewed proposal arrives that was not tried yet.
  const fresh = (game) => !staged.games[game.id] ||
    (proposed.has(game.id) && !staged.games[game.id].tried.some((entry) => entry.id === proposed.get(game.id).id && entry.reviewed));
  const targets = state.games.filter((game) =>
    (!ids?.length || ids.includes(game.id)) && !game.trailer_url && (game.description || game.image_url) &&
    (retry || fresh(game))).slice(0, limit);
  let dirty = 0;
  const checkpoint = async (force = false) => { if (force || !(++dirty % 25)) await atomic(stagedPath, staged); };

  await pool(targets, 4, async (game) => {
    const entity = await loadEntity(dir, game.qid);
    const record = staged.games[game.id] = { title: game.title, qid: game.qid, at: new Date().toISOString(), tried: [] };
    const rejected = new Set((game.provenance?.rejectedTrailers || []).map((old) => old.url));
    const candidates = new Map();
    const add = (id, source, extra = {}) => {
      if (validId(id) && !rejected.has(watchUrl(id)) && !candidates.has(id)) candidates.set(id, { id, source, ...extra });
    };
    const proposal = proposed.get(game.id);
    if (proposal) add(proposal.id, proposal.source, { reviewed: true, reviewer: proposal.reviewer });
    for (const old of game.provenance?.mediaRefinement?.candidates || [])
      if (old.id && typeof old.title === "string")
        add(old.id, old.source || "refino automático anterior", { official: Boolean(old.official), knownTitle: old.title, knownChannel: old.channel });
    for (const id of values(entity, "P1651")) add(id, game.provenance?.wikidata || "Wikidata P1651", { official: true });
    const slug = gogSlug(entity);
    if (slug) try {
      const product = await gogProduct(net, slug);
      if (product && (sameTitle(game, product.title) || compatibleTitle(game.title, product.title, game.aliases)))
        for (const id of product.videos.slice(0, 4)) add(id, `https://www.gog.com/en/game/${slug}`, { official: true });
    } catch (error) { record.tried.push({ source: "GOG", error: error.message }); }
    // The collector's archive pass (media version 3) already recorded what TheGamesDB lists.
    if ((game.provenance?.mediaRefinement?.version || 0) < MEDIA_VERSION) try {
      const search = await net.get(`https://thegamesdb.net/search.php?name=${encodeURIComponent(stripYear(game.title))}`, { cap: 2_000_000 });
      for (const match of archiveSearch(search.bytes.toString(), game, "tgdb").slice(0, 2)) {
        const page = await net.get(match.url, { cap: 2_000_000 });
        const parsed = archivePage(page.bytes.toString(), game, match.url, "tgdb", match);
        for (const video of parsed?.videos || []) add(video.id, match.url, { official: false });
      }
    } catch (error) { record.tried.push({ source: "TheGamesDB", error: error.message }); }

    const accepted = [];
    for (const candidate of [...candidates.values()].slice(0, 8)) {
      // A stored title that the policy rejects needs no network round trip.
      if (candidate.knownTitle !== undefined &&
          !trailerScore({ title: candidate.knownTitle, author_name: candidate.knownChannel }, game, candidate)) {
        record.tried.push({ id: candidate.id, source: candidate.source, title: candidate.knownTitle, score: 0, offline: true });
        continue;
      }
      try {
        const data = await net.json(oembedUrl(candidate.id), { cap: 200_000, ttlDays: 14 });
        const score = trailerScore(data, game, candidate);
        record.tried.push({ id: candidate.id, source: candidate.source, title: data.title, channel: data.author_name, score,
          ...(candidate.reviewed ? { reviewed: true } : {}) });
        if (score > 0) accepted.push({ id: candidate.id, url: watchUrl(candidate.id), title: data.title, channel: data.author_name,
          channelUrl: data.author_url, score, discoverySource: candidate.source, official: Boolean(candidate.official),
          ...(candidate.reviewed ? { reviewedBy: candidate.reviewer || "Refino LLM" } : {}),
          oembed: true, ...(data.oembedVia ? { oembedVia: data.oembedVia } : {}) });
      } catch (error) { record.tried.push({ id: candidate.id, source: candidate.source, error: error.message, ...(candidate.reviewed ? { reviewed: true } : {}) }); }
    }
    // A reviewed pick wins over automatic candidates; then score, then official source.
    accepted.sort((a, b) => Number(Boolean(b.reviewedBy)) - Number(Boolean(a.reviewedBy)) || b.score - a.score || Number(b.official) - Number(a.official));
    if (accepted[0]) record.candidate = { ...accepted[0], method: "Descoberta automática em fonte vinculada à identidade; título conferido por oEmbed",
      playbackTested: false, review: "candidate", discoveredAt: new Date().toISOString() };
    await checkpoint();
  });
  await checkpoint(true);
  const all = Object.values(staged.games);
  return { command: "trailers", targets: targets.length, staged: all.length, stagedCandidates: all.filter((g) => g.candidate).length, network: net.counters };
}
