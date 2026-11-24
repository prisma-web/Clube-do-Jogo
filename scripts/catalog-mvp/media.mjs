// Shared first-pass and selective-refinement policy. All I/O is supplied by the
// locked worker, so retries, source cooldowns and the local-only boundary agree.
import sharp from "sharp";
import { discoverGallery } from "./gallery.mjs";
import { acceptGallery, GALLERY_TARGET } from "./gallery-assets.mjs";
import {
  values,
  clean,
  meta,
  attributes,
  videoIds,
  normalize,
} from "../catalog-pilot/model.mjs";
import { mentionsGame, trailerMatch } from "./trailer-match.mjs";
import {
  compatibleTitle,
  officialPageMatches,
  wikipediaArticleMatches,
  wikipediaImageUsable,
} from "./policy.mjs";

export const MEDIA_VERSION = 3;
const supplements = {
  // Source discovered during assisted research; no hardcoded image/video IDs.
  Q105688771: [
    "https://legends.arceus.pokemon.com/en-us/",
    "https://legends.arceus.pokemon.com/en-us/shop/",
  ],
};
export const portrait = (c) => Number(c?.height) > Number(c?.width) * 1.15;
export const orientation = (c) =>
  !(Number(c?.width) > 0 && Number(c?.height) > 0)
    ? "unknown"
    : portrait(c)
      ? "vertical"
      : Number(c.width) > Number(c.height) * 1.15
        ? "horizontal"
        : "square";
/** Single cover encoding for every writer: inside 600×900, WebP quality 80. */
export const COVER_ENCODING = { format: "webp", quality: 80, maxWidth: 600, maxHeight: 900 };
export async function encodeCover(input) {
  const decoder = Buffer.isBuffer(input)
    ? sharp(input, { limitInputPixels: 24_000_000 })
    : input;
  const bytes = await decoder
    .rotate()
    .resize({
      width: COVER_ENCODING.maxWidth,
      height: COVER_ENCODING.maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: COVER_ENCODING.quality })
    .toBuffer();
  const stored = await sharp(bytes).metadata();
  return {
    bytes,
    stored: {
      storedWidth: stored.width,
      storedHeight: stored.height,
      orientation: orientation(stored),
      compression: { ...COVER_ENCODING, at: new Date().toISOString() },
    },
  };
}
export function betterCover(current, next) {
  if (!(next.width > 0 && next.height > 0)) return false;
  if (!current) return true;
  // Never replace accepted portrait art just because a new candidate exists.
  return !portrait(current) && portrait(next);
}
export function steamCover(item, game, appid) {
  if (
    item?.success !== 1 ||
    item.appid !== Number(appid) ||
    !compatibleTitle(game.title, item.name, game.aliases)
  )
    return null;
  const a = item.assets,
    filename = a?.library_capsule_2x || a?.library_capsule;
  const format = a?.asset_url_format;
  if (
    !filename ||
    !/^[a-zA-Z0-9_./-]+$/.test(filename) ||
    filename.includes("..") ||
    !format?.startsWith(`steam/apps/${appid}/`) ||
    !format.includes("${FILENAME}")
  )
    return null;
  const url = new URL(
    "https://shared.fastly.steamstatic.com/store_item_assets/" +
      format.replace("${FILENAME}", filename),
  );
  if (!url.pathname.startsWith(`/store_item_assets/steam/apps/${appid}/`))
    return null;
  return {
    url: url.href,
    source: `https://store.steampowered.com/app/${appid}/`,
    kind: "Capa vertical de biblioteca Steam",
    review: "automatic-current-store",
    assetRole: "library_capsule",
    manifestModifiedAt: item.assets.last_modified,
  };
}
/**
 * Key-less library capsule at its conventional path. It can lag behind the store
 * manifest (stale Early Access art), so it is only the fallback after `steamCover`.
 */
export function steamPortraitCover(appid) {
  if (!/^\d+$/.test(String(appid))) return null;
  return {
    url: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900_2x.jpg`,
    source: `https://store.steampowered.com/app/${appid}/`,
    kind: "Capa vertical de biblioteca Steam",
    review: "automatic-public-steam-capsule",
    assetRole: "library_600x900_2x",
  };
}
export function pageIdentity(html, game) {
  return [
    meta(html, "og:title"),
    /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1],
  ]
    .map(clean)
    .find((t) => officialPageMatches(game.title, t, game.aliases));
}
export function rankedVideos(videos) {
  const byId = new Map();
  for (const v of videos) {
    const old = byId.get(v.id);
    if (
      !old ||
      (v.official ? 1 : 0) > (old.official ? 1 : 0) ||
      (v.contextScore || 0) > (old.contextScore || 0)
    )
      byId.set(v.id, v);
  }
  return [...byId.values()].sort(
    (a, b) =>
      (b.contextScore || 0) - (a.contextScore || 0) ||
      Number(!!b.official) - Number(!!a.official),
  );
}
export function pageVideos(html, source) {
  return videoIds(html).map((id) => {
    const at = html.indexOf(id);
    // Context affects ordering only; oEmbed title + edition still decide acceptance.
    const context = normalize(
      clean(html.slice(Math.max(0, at - 180), at + 180)),
    );
    const contextScore =
      /behind the scenes|making of|soundtrack|walkthrough/.test(context)
        ? -100
        : /launch trailer|release trailer/.test(context)
          ? 100
          : /trailer|reveal/.test(context)
            ? 50
            : 0;
    return { id, source, official: true, contextScore };
  });
}
export function videoProbeCandidates(videos, limit = 6) {
  const ranked = rankedVideos(videos), seenSources = new Set(), first = [], rest = [];
  for (const candidate of ranked) {
    const key = candidate.source || "unknown";
    if (seenSources.has(key)) rest.push(candidate);
    else { seenSources.add(key); first.push(candidate); }
  }
  return [...first, ...rest].slice(0, limit);
}
export function needsRefinement(game, now = Date.now()) {
  if (!game.image_url && !game.description) return false;
  const galleryComplete = !Array.isArray(game.screenshot_urls) || game.screenshot_urls.length >= GALLERY_TARGET;
  if (game.trailer_url && portrait(game.provenance.cover) && galleryComplete) return false;
  const last = game.provenance.mediaRefinement;
  if (!last || last.version < MEDIA_VERSION) return true;
  // A local resource pause is not a failed source. Resume the interrupted game;
  // network requests still honor the worker's persisted per-host cooldowns.
  if (last.issues?.includes("Stopped")) return true;
  // Missing assets are not a reason to hammer the same sources on every run.
  return last.issues?.length > 0 && Date.parse(last.at) + 86400000 <= now;
}
export function trailerScore(data, game, candidate = {}) {
  const year = /\((\d{4})\)$/.exec(game.title)?.[1];
  const names = [game.title, ...(game.aliases || [])].map((n) =>
    n.replace(/\s*\(\d{4}\)$/, ""),
  );
  const score = trailerMatch(data.title, names, {
    year,
    releaseYear: Number.isInteger(game.release_year) ? game.release_year : undefined,
    official: Boolean(candidate?.official),
    reviewed: Boolean(candidate?.reviewed),
  });
  if (score) return score;
  // A reviewed pick on the publisher's own channel may not say "trailer" at all.
  if (candidate?.reviewed && mentionsGame(data.title, names)) {
    const channel = normalize(data.author_name);
    const owners = [...(game.developers || []), ...(game.publishers || []), names[0].split(/[\s:]/)[0]]
      .map(normalize).filter((owner) => owner.length >= 4);
    if (/\bofficial\b/.test(channel) || owners.some((owner) => channel.includes(owner))) return 40;
  }
  // Narrow fallback: verified game page + known official Pokémon channel.
  // Allows its Arceus evolution presentation, not arbitrary title matches.
  if (
    candidate?.official &&
    /^(?:the official pokemon youtube channel|pokemon official youtube channel|pokemon)$/.test(
      normalize(data.author_name),
    ) &&
    names.some((name) => normalize(data.title).includes(normalize(name))) &&
    !/soundtrack|\bdlc\b|update|expansion/.test(normalize(data.title))
  )
    return 40;
  return 0;
}

export async function improveMedia(game, entity, io) {
  const report = {
    version: MEDIA_VERSION,
    at: new Date().toISOString(),
    candidates: [],
    issues: [],
    requests: 0,
    coverChanged: false,
    trailerChanged: false,
  };
  const get = async (...args) => {
    if (report.requests >= 26) throw Error("Media request budget reached");
    report.requests++;
    return io.get(...args);
  };
  const json = async (url) => JSON.parse((await get(url)).bytes.toString());
  const attempt = async (fn) => {
    try {
      return await fn();
    } catch (e) {
      report.issues.push(e.message);
      return null;
    }
  };
  const wantCover = !game.image_url || !portrait(game.provenance.cover);
  const candidates = [];
  const consider = async (c) =>
    attempt(async () => {
      if (
        (game.provenance.rejectedCovers || []).some(
          (old) => old.url === c.url,
        ) ||
        c.url === game.provenance.cover?.url
      )
        return;
      const r = await get(c.url, 8_000_000),
        decoder = sharp(r.bytes, { limitInputPixels: 24_000_000 }),
        m = await decoder.metadata();
      if (!wikipediaImageUsable(m.width, m.height, c.url))
        throw Error(`Media too small: ${m.width}x${m.height}`);
      const candidate = { ...c, width: m.width, height: m.height, orientation: orientation(m) };
      report.candidates.push(candidate);
      // A horizontal fallback stays in the legacy first pass. Refinement only upgrades.
      if (
        !portrait(candidate) ||
        !betterCover(game.image_url ? game.provenance.cover : null, candidate)
      )
        return;
      const { bytes, stored } = await encodeCover(decoder);
      await io.publishCover(
        {
          ...candidate,
          ...stored,
          bytes: bytes.length,
          refinedAt: report.at,
          mediaVersion: MEDIA_VERSION,
        },
        bytes,
      );
      report.coverChanged = true;
    });
  const appids = [...new Set(values(entity, "P1733"))];
  if (wantCover && appids.length === 1 && /^\d+$/.test(appids[0])) {
    const id = appids[0];
    // The store manifest names the current, name-checked capsule. The conventional
    // path is the fallback when the manifest is unavailable or lists no capsule.
    // false: the store names another game for this appid; never fall back then.
    let identity = null;
    await attempt(async () => {
      const url =
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" +
        encodeURIComponent(
          JSON.stringify({
            ids: [{ appid: Number(id) }],
            context: { language: "english", country_code: "US" },
            data_request: { include_assets: true },
          }),
        );
      const data = await json(url);
      const item = data.response?.store_items?.find((g) => g.appid === Number(id));
      if (item?.success === 1 && item.name)
        identity = compatibleTitle(game.title, item.name, game.aliases);
      const candidate = steamCover(item, game, id);
      if (candidate) await consider(candidate);
    });
    if (!report.coverChanged && identity !== false)
      await consider(steamPortraitCover(id));
  }
  const videos = values(entity, "P1651")
    .filter((id) => /^[\w-]{11}$/.test(id))
    .map((id) => ({ id, source: game.provenance.wikidata }));
  const previous = [
    game.provenance.cover?.source,
    game.provenance.synopsis?.source,
  ].filter(
    (u) => u && !/wikipedia\.org|wikidata\.org|steampowered\.com/.test(u),
  );
  const officials = [
    ...new Set([
      ...previous,
      ...(supplements[game.qid] || []),
      ...values(entity, "P856"),
    ]),
  ].filter((u) => typeof u === "string");
  const nintendo = [...new Set(values(entity, "P12418"))];
  if (nintendo.length === 1)
    officials.push(`https://www.nintendo.com/en-gb/Games/-${nintendo[0]}.html`);
  if (!game.trailer_url || (wantCover && !report.coverChanged)) {
    for (const url of officials.slice(0, 3)) {
      if (game.trailer_url && (!wantCover || report.coverChanged)) break;
      await attempt(async () => {
        const r = await get(url.replace(/^http:/, "https:")),
          html = r.bytes.toString();
        if (!pageIdentity(html, game))
          throw Error(`Official page identity mismatch: ${r.url}`);
        videos.push(...pageVideos(html, r.url));
        if (!wantCover || report.coverChanged) return;
        const baseTag = /<base\b[^>]*>/i.exec(html)?.[0];
        const base = baseTag
          ? new URL(attributes(baseTag).href, r.url).href
          : r.url;
        for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
          const a = attributes(tag),
            src = a.src || a["data-src"];
          if (src && /packshot|boxart|buy-retail|PS_NSwitch/i.test(src))
            candidates.push({
              url: new URL(clean(src), base).href,
              source: r.url,
              kind: "Box frontal oficial",
              review: "automatic-identity-matched",
            });
        }
      });
    }
  }
  if (wantCover && !report.coverChanged)
    for (const c of candidates.slice(0, 2)) {
      await consider(c);
      if (report.coverChanged) break;
    }
  if (wantCover && !report.coverChanged && entity.sitelinks?.enwiki?.title)
    await attempt(async () => {
      const title = entity.sitelinks.enwiki.title;
      const data = await json(
        "https://en.wikipedia.org/w/api.php?" +
          new URLSearchParams({
            action: "query",
            format: "json",
            titles: title,
            redirects: "1",
            prop: "pageimages|pageprops",
            ppprop: "wikibase_item",
            piprop: "original|thumbnail",
            pithumbsize: "720",
            pilicense: "any",
          }),
      );
      const page = Object.values(data.query?.pages || {})[0];
      if (!wikipediaArticleMatches(game.qid, page, data.query?.redirects))
        throw Error("Wikipedia media identity mismatch");
      const image = page.thumbnail || page.original;
      if (image?.source && (!image.width || portrait(image)))
        await consider({
          url: image.source,
          source: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(" ", "_"))}`,
          kind: "Imagem principal da Wikipédia",
          review: "candidate-rights-pending",
        });
    });
  if (io.publishScreenshot && ((game.screenshot_urls || []).length < GALLERY_TARGET || !game.trailer_url)) {
    await attempt(async () => {
      const discovery = await discoverGallery(game, entity, { get }, { maxRequests: 8, seekTrailer: !game.trailer_url });
      videos.push(...discovery.videoCandidates);
      report.issues.push(...discovery.issues);
      const gallery = await acceptGallery(game, discovery.candidates, { get, publishScreenshot: io.publishScreenshot });
      report.galleryAdded = gallery.added;
      report.galleryDuplicates = gallery.duplicates;
      report.issues.push(...gallery.issues);
      report.galleryCount = game.screenshot_urls.length;
    });
  }
  if (!game.trailer_url) {
    const accepted = [];
    // Official pages often list short feature clips before the actual trailer.
    // Six bounded metadata probes avoid dropping the latter after three rejects.
    for (const candidate of videoProbeCandidates(videos))
      await attempt(async () => {
        const url = `https://www.youtube.com/watch?v=${candidate.id}`;
        if (
          (game.provenance.rejectedTrailers || []).some(
            (old) => old.url === url,
          )
        )
          return;
        const data = await json(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
        );
        const score = trailerScore(data, game, candidate);
        report.candidates.push({
          ...candidate,
          title: data.title,
          channel: data.author_name,
          score,
        });
        if (score > 0)
          accepted.push({
            ...candidate,
            url,
            score,
            title: data.title,
            channel: data.author_name,
            playbackTested: false,
            review: "candidate",
            mediaVersion: MEDIA_VERSION,
          });
      });
    accepted.sort((a, b) => b.score - a.score);
    if (accepted[0]) {
      game.trailer_url = accepted[0].url;
      game.provenance.trailer = accepted[0];
      report.trailerChanged = true;
    }
  }
  return report;
}
