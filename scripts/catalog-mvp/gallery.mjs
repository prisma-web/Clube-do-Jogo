// Discovery only: the worker owns HTTP safety, caching, image validation and publication.
import { attributes, clean, meta, normalize, values, videoIds } from "../catalog-pilot/model.mjs";
import { officialPageMatches } from "./policy.mjs";

export const GALLERY_VERSION = 1;
// Keep replacements for 404s/near-duplicates; the publisher accepts at most five.
const LIMIT = 10;
const TARGET = 5;
const platformKey = (s) => {
  const key = normalize(s).replace(/^(sony|sega|microsoft|nintendo) /, "")
    .replace(/^playstation 1$/, "playstation").replace(/^windows$/, "pc")
    .replace(/^game cube$/, "gamecube");
  return ({ "entertainment system nes": "nes", "entertainment system": "nes",
    "super nintendo snes": "snes", "super nintendo entertainment system": "snes",
    "super nintendo": "snes", "mega drive": "genesis", "genesis mega drive": "genesis",
    "playstation portable": "psp" })[key] || key;
};
// Only a parenthesized year is a disambiguator ("Resident Evil 2 (2019)"). A bare trailing
// year is part of the name: "Pro Evolution Soccer 2013" is not "Pro Evolution Soccer 2012".
const titleKey = (s) => normalize(String(s || "").replace(/\s*\(\d{4}\)\s*$/, ""));

function exactTitle(game, title) {
  const explicitYear = /\((\d{4})\)\s*$/.exec(String(title || ""))?.[1];
  const expectedYear = /\((\d{4})\)\s*$/.exec(game.title)?.[1] || gameYear(game);
  // Parenthesized years distinguish same-name remakes in Steam and archives.
  if (explicitYear && expectedYear && Number(explicitYear) !== Number(expectedYear)) return false;
  const key = titleKey(title), main = titleKey(game.title);
  // Short aliases such as “Halo” or “Pokémon Legends” can also identify another game.
  return [game.title, ...(game.aliases || []).filter((a) => titleKey(a).length >= main.length * 0.8)]
    .some((name) => titleKey(name) === key);
}
function gameYear(game) {
  const dates = (game.releases || []).filter((r) => r.precision >= 9)
    .map((r) => Number(/^\+?(\d{4})/.exec(r.date || "")?.[1])).filter(Number.isFinite);
  return game.release_year || (dates.length ? Math.min(...dates) : null);
}
function platformMatches(game, platform) {
  return (game.platforms || []).some((p) => platformKey(p) === platformKey(platform));
}
function identityMatches(game, title, platform, year) {
  const expected = gameYear(game);
  // Date is required on archive sources: a title alone cannot distinguish a remake.
  return exactTitle(game, title) && platformMatches(game, platform) && expected && year
    && Math.abs(expected - year) <= 2;
}
function https(raw, base) {
  try { const u = new URL(clean(raw), base); return u.protocol === "https:" ? u.href : null; }
  catch { return null; }
}
function unique(items) { return [...new Map(items.map((c) => [c.url, c])).values()]; }

export function steamGallery(data, game, appid) {
  const entry = data?.[appid];
  if (!entry?.success || entry.data?.steam_appid !== Number(appid) || !exactTitle(game, entry.data.name)) return [];
  return unique((entry.data.screenshots || []).flatMap((shot) => {
    const url = https(shot.path_full);
    if (!url) return [];
    const u = new URL(url);
    if (!/(^|\.)steamstatic\.com$|(^|\.)steamcdn-a\.akamaihd\.net$/.test(u.hostname) ||
        !u.pathname.includes(`/apps/${appid}/`)) return [];
    return [{ url, source: `https://store.steampowered.com/app/${appid}/`, kind: "Screenshot Steam", sourceGameId: String(appid) }];
  })).slice(0, LIMIT);
}

function officialIdentity(html, game, source) {
  const title = [meta(html, "og:title"), /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]];
  const host = new URL(source).hostname;
  return /(^|\.)(nintendo\.com|pokemon\.com)$/.test(host)
    && title.some((t) => officialPageMatches(game.title, clean(t || ""), game.aliases));
}
export function officialGallery(html, game, source) {
  if (!officialIdentity(html, game, source)) return [];
  const host = new URL(source).hostname;
  // Pokémon shop pages contain preorder outfits/masks, not a representative gallery.
  if (/(^|\.)pokemon\.com$/.test(host) && /\/(?:shop|buy)\/?$/.test(new URL(source).pathname)) return [];
  const plain = html.replaceAll("\\/", "/").replaceAll('\\"', '"');
  const urls = [...plain.matchAll(/["']([^"'<>\s]*(?:06_screenshots\/|assets\/screens\/)[^"'<>\s]+\.(?:jpg|jpeg|png|webp)(?:\?[^"'<>\s]*)?)["']/gi)]
    .map((m) => https(m[1], /^(?:en-us\/|assets\/)/.test(m[1]) ? new URL("/", source).href : source))
    .filter(Boolean)
    .filter((u) => /(^|\.)(nintendo\.com|pokemon\.com)$/.test(new URL(u).hostname));
  return unique(urls.map((url) => ({ url, source, kind: "Screenshot oficial" }))).slice(0, LIMIT);
}

export function archiveSearch(html, game, provider) {
  const results = [];
  for (const m of html.matchAll(/<a\b([^>]*?)>([\s\S]*?)<\/a>/gi)) {
    const a = attributes(m[1]), body = m[2];
    if (provider === "tgdb") {
      const id = /^(?:\.\/|\/)?game\.php\?id=(\d+)$/.exec(a.href || "")?.[1];
      if (!id) continue;
      const ps = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((p) => clean(p[1]));
      const year = Number(/\b(\d{4})-\d{2}-\d{2}\b/.exec(ps.join(" "))?.[1]);
      const platform = clean(/<p[^>]*class=["'][^"']*text-muted[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1] || "");
      if (identityMatches(game, ps[0], platform, year)) results.push({ id, title: ps[0], platform, year,
        englishRegion: /United States of America|Europe|United Kingdom/.test(clean(body)),
        url: `https://thegamesdb.net/game.php?id=${id}` });
    } else {
      const id = /^\/games\/details\/(\d+-[\w-]+)$/.exec(a.href || "")?.[1];
      const title = clean(/<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(body)?.[1] || "");
      const platform = clean(/<h3[^>]*>[\s\S]*?<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1] || "");
      if (id && exactTitle(game, title) && platformMatches(game, platform))
        results.push({ id, title, platform, url: `https://gamesdb.launchbox-app.com/games/details/${id}` });
    }
  }
  return [...new Map(results.map((r) => [r.id, r])).values()]
    .sort((a, b) => Number(!!b.englishRegion) - Number(!!a.englishRegion) || (a.year || 9999) - (b.year || 9999));
}

export function archivePage(html, game, source, provider, expected = {}) {
  const title = clean(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || "");
  const platform = provider === "tgdb"
    ? clean(/Platform:\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(html)?.[1] || "")
    : clean(/>\s*Platform\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i.exec(html)?.[1] || "");
  const year = Number((provider === "tgdb" ? /ReleaseDate:\s*(\d{4})/.exec(html)
    : /<time\b[^>]*datetime=["'][^"']*?\b(\d{4})["']/.exec(html))?.[1]);
  if (!identityMatches(game, title, platform, year) || (expected.platform && platformKey(expected.platform) !== platformKey(platform)))
    return null;
  const sourceGameId = provider === "tgdb" ? new URL(source).searchParams.get("id") : expected.id;
  const candidates = [];
  if (provider === "tgdb") {
    for (const m of html.matchAll(/href=["'](https:\/\/cdn\.thegamesdb\.net\/images\/original\/screenshots\/([^"']+))["']/gi)) {
      if (!m[2].startsWith(`${sourceGameId}-`)) continue;
      candidates.push({ url: m[1], source, sourceGameId, platform, kind: "Screenshot TheGamesDB" });
    }
  }
  return { candidates: unique(candidates).slice(0, LIMIT), videos: videoIds(html).map((id) => ({ id, source, official: false })), platform, year };
}

export function launchboxGallery(html, game, source, platform) {
  const candidates = [];
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const a = attributes(m[0]), caption = clean(a["data-title"] || "");
    const parts = /^(.*?) - Screenshot - Gameplay(?: Image)?(?: \([^)]*\))?$/.exec(caption);
    if (!parts || !exactTitle(game, parts[1])) continue;
    const url = https(a.href);
    if (url && new URL(url).hostname === "images.launchbox-app.com")
      candidates.push({ url, source, platform, kind: "Screenshot LaunchBox", sourceGameId: /\/images\/(\d+)/.exec(source)?.[1] });
  }
  return unique(candidates).slice(0, LIMIT);
}

/** Return candidates, never publish. All network requests use the caller's guarded I/O. */
export async function discoverGallery(game, entity, io, options = {}) {
  const report = { version: GALLERY_VERSION, candidates: [], videoCandidates: [], issues: [], requests: 0 };
  const maxRequests = options.maxRequests ?? 8;
  let archiveVideoFound = false;
  // Official product pages also contain feature/DLC clips. Their unvalidated IDs
  // must not suppress an independent archive search for the actual game trailer.
  const satisfied = () => report.candidates.length >= TARGET && (!options.seekTrailer || archiveVideoFound);
  const get = async (url) => {
    if (report.requests >= maxRequests) throw Error("Gallery request budget reached");
    report.requests++;
    return io.get(url, 2_000_000);
  };
  const attempt = async (fn) => { try { return await fn(); } catch (e) { report.issues.push(e.message); return null; } };
  const add = (items) => { report.candidates = unique([...report.candidates, ...items]).slice(0, LIMIT); };
  const officialVideos = (html, source) => {
    if (officialIdentity(html, game, source)) report.videoCandidates.push(...videoIds(html).map((id) => ({ id, source, official: true })));
  };
  const appids = [...new Set(values(entity, "P1733"))].filter((s) => /^\d+$/.test(s));
  if (appids.length === 1) await attempt(async () => {
    const r = await get(`https://store.steampowered.com/api/appdetails?appids=${appids[0]}&l=english`);
    add(steamGallery(JSON.parse(r.bytes.toString()), game, appids[0]));
  });
  if (satisfied()) return report;

  const officialUrls = [...new Set([
    game.provenance?.cover?.source, game.provenance?.synopsis?.source, ...values(entity, "P856"),
    ...values(entity, "P12418").filter((id) => /^\d+$/.test(id)).map((id) => `https://www.nintendo.com/en-gb/Games/-${id}.html`),
  ].filter((s) => typeof s === "string"))].filter((s) => {
    try { return /(^|\.)(nintendo\.com|pokemon\.com)$/.test(new URL(s).hostname); } catch { return false; }
  });
  for (const url of officialUrls.slice(0, 2)) {
    if (satisfied()) break;
    await attempt(async () => {
      const r = await get(url.replace(/^http:/, "https:")), html = r.bytes.toString();
      officialVideos(html, r.url);
      // Follow only a discovered same-origin gameplay link; never guess an asset path.
      if (!satisfied() && /(^|\.)pokemon\.com$/.test(new URL(r.url).hostname)) {
        const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => attributes(m[0]).href).filter(Boolean);
        const gameplay = links.map((u) => https(u, r.url)).find((u) => u && new URL(u).origin === new URL(r.url).origin && /\/gameplay\/?$/.test(new URL(u).pathname) && u !== r.url);
        if (gameplay) {
          const child = await get(gameplay), childHtml = child.bytes.toString();
          add(officialGallery(childHtml, game, child.url));
          officialVideos(childHtml, child.url);
        }
      }
      add(officialGallery(html, game, r.url));
    });
  }
  if (satisfied() || !gameYear(game)) return report;
  await attempt(async () => {
    const result = await get(`https://thegamesdb.net/search.php?name=${encodeURIComponent(game.title.replace(/\s*\(\d{4}\)$/, ""))}`);
    const matches = archiveSearch(result.bytes.toString(), game, "tgdb");
    // Regional duplicates often have no screenshots; one additional exact record
    // is useful, while keeping enough budget for the independent fallback.
    for (const match of matches.slice(0, 2)) {
      if (report.requests + 1 > maxRequests) break;
      const page = await get(match.url), parsed = archivePage(page.bytes.toString(), game, page.url, "tgdb", match);
      if (parsed) {
        add(parsed.candidates); report.videoCandidates.push(...parsed.videos);
        archiveVideoFound ||= parsed.videos.length > 0;
      }
      else report.issues.push("TheGamesDB edition identity mismatch");
      if (parsed?.candidates.length) break;
    }
  });
  if (satisfied() || report.requests + 3 > maxRequests) return report;
  await attempt(async () => {
    const result = await get(`https://gamesdb.launchbox-app.com/games/results/${encodeURIComponent(game.title.replace(/\s*\(\d{4}\)$/, ""))}`);
    const preferredPlatform = report.candidates.find((c) => c.platform)?.platform;
    const match = archiveSearch(result.bytes.toString(), game, "launchbox")
      .sort((a, b) => Number(platformKey(b.platform) === platformKey(preferredPlatform || "")) - Number(platformKey(a.platform) === platformKey(preferredPlatform || "")))[0];
    if (!match) return;
    const page = await get(match.url), parsed = archivePage(page.bytes.toString(), game, page.url, "launchbox", match);
    if (!parsed) { report.issues.push("LaunchBox edition identity mismatch"); return; }
    report.videoCandidates.push(...parsed.videos);
    archiveVideoFound ||= parsed.videos.length > 0;
    const images = await get(match.url.replace("/details/", "/images/"));
    add(launchboxGallery(images.bytes.toString(), game, images.url, parsed.platform));
  });
  return report;
}
