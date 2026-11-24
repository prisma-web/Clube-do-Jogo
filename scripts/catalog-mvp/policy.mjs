import { isIP } from "node:net";
import { values, releaseRows } from "../catalog-pilot/model.mjs";

export const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function privateAddress(ip) {
  if (isIP(ip) === 6) return /^(::|fc|fd|fe[89ab]|ff)/i.test(ip);
  if (isIP(ip) !== 4) return true;
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && [0, 168].includes(b)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && [18, 19].includes(b))
  );
}
export function sourceUrl(raw) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    /(^|\.)(localhost|igdb\.com|rawg\.io)$/.test(u.hostname)
  )
    throw new Error("Fonte não permitida");
  if (isIP(u.hostname.replace(/[\[\]]/g, "")))
    throw new Error("Fonte deve ter hostname público");
  return u;
}
export function retryDelay(header, attempt = 0, now = Date.now()) {
  const parsed = /^\d+$/.test(header || "")
    ? Number(header) * 1000
    : Date.parse(header || "") - now;
  return Math.max(5000 * 2 ** attempt, Number.isFinite(parsed) ? parsed : 0);
}
export function nextCheck(game, now = Date.now()) {
  const parse = (r) => {
    const match = /^\+?(\d{4})-(\d{2})-(\d{2})/.exec(r.date || "");
    if (!match) return null;
    const year = Number(match[1]),
      month = Number(match[2]),
      date = Number(match[3]);
    const precision = r.precision ?? (month === 0 ? 9 : date === 0 ? 10 : 11);
    // These bounds are scheduling uncertainty, not inferred publication dates.
    if (precision === 9)
      return { start: Date.UTC(year, 0, 1), end: Date.UTC(year + 1, 0, 1) - 1 };
    if (precision < 10 || month < 1 || month > 12) return null;
    if (precision === 10)
      return {
        start: Date.UTC(year, month - 1, 1),
        end: Date.UTC(year, month, 1) - 1,
      };
    const start = Date.UTC(year, month - 1, date);
    if (date < 1 || new Date(start).getUTCMonth() !== month - 1) return null;
    return { start, end: start + 86400000 - 1 };
  };
  const dates = (game.releases || []).map(parse).filter(Boolean);
  const day = 86400000;
  // Dates without event qualifiers are not silently treated as full release dates.
  const future =
    (dates.length > 0 && dates.every((d) => d.start > now)) ||
    game.release_year > new Date(now).getUTCFullYear();
  const recent =
    dates.some((d) => d.start <= now + 90 * day && d.end >= now - 90 * day) ||
    game.release_year >= new Date(now).getUTCFullYear();
  const unknown = !dates.length && !game.release_year;
  return new Date(
    now + (future ? 3 : recent || unknown ? 7 : 180) * day,
  ).toISOString();
}
export function fullReleaseYear(releases) {
  const years = releases
    .filter((r) => r.event === "Lançamento completo" && r.precision >= 9)
    .map((r) => Number(/^\+?(\d{4})/.exec(r.date || "")?.[1]))
    .filter(Number.isFinite);
  return years.length ? Math.min(...years) : null;
}
const PRE_RELEASE = /acesso antecipado|early access|alfa|alpha|beta|demo|an[uú]ncio|announce/i;
/**
 * Year shown on the card. An explicitly qualified full release wins. Otherwise the
 * earliest publication date (Wikidata P577) that is not a pre-release event: P577 on a
 * game item is its first publication, and later ports only add later dates.
 */
export function releaseYear(releases) {
  const full = fullReleaseYear(releases);
  if (full) return { year: full, basis: "full-release" };
  const years = (releases || [])
    .filter((r) => r.precision >= 9 && !PRE_RELEASE.test(r.event || ""))
    .map((r) => Number(/^\+?(\d{4})/.exec(r.date || "")?.[1]))
    .filter((year) => Number.isInteger(year) && year >= 1950 && year <= 2100);
  return years.length
    ? { year: Math.min(...years), basis: "earliest-publication" }
    : null;
}
export const RELEASE_YEAR_BASIS = {
  "full-release":
    "Wikidata: evento explicitamente qualificado como lançamento completo",
  "earliest-publication":
    "Wikidata: data de publicação (P577) mais antiga, sem qualificador de pré-lançamento",
};
/**
 * Records that the year was derived from release rows already on the record, and what the
 * field held before. review.mjs uses it so the derivation does not invalidate media reviews.
 * A full release is new evidence: it clears the marker.
 */
export function markDerivedYear(provenance, derived, previous, at = new Date().toISOString()) {
  if (derived.basis === "earliest-publication")
    provenance.releaseYearDerived = { year: derived.year, previous: previous ?? null, basis: derived.basis, at };
  else delete provenance.releaseYearDerived;
  return provenance;
}
/**
 * A record whose minimum fields rest on production data (legacy-reconcile.mjs) is "legacy":
 * it resolves references by id but is never published in search. A real cover and synopsis
 * from the collector's sources (replacing the igdb-legacy ones) make it ready again.
 */
export const legacyBacked = (game) =>
  Boolean(game.provenance?.legacy) &&
  (!game.qid || game.provenance?.cover?.source === "igdb-legacy" || game.provenance?.synopsis?.source === "igdb-legacy");
export function readiness(game) {
  if (legacyBacked(game)) return "legacy";
  return game.image_url && game.description?.trim() && game.platforms?.length
    ? "ready"
    : game.description || game.platforms?.length
      ? "review"
      : "collected";
}
export function compatibleTitle(expected, actual, aliases = []) {
  const a = normalize(actual);
  return [expected, ...aliases].some((s) => {
    const n = normalize(s).replace(/ \d{4}$/, "");
    return (
      a === n ||
      (a.startsWith(n + " ") &&
        /^(game of the year|definitive edition|complete edition|the final cut|directors cut|goty)$/.test(
          a.slice(n.length + 1),
        ))
    );
  });
}

export function officialPageMatches(expected, pageTitle, aliases = []) {
  // A product title followed by publisher/navigation is common. A sequel or
  // publisher homepage is not evidence for this game's artwork.
  const lead = String(pageTitle || "")
    .split(/\s[|–—]\s|\s-\s/)[0]
    .trim();
  if (compatibleTitle(expected, lead, aliases)) return true;
  const product = normalize(lead).replace(/ official(?: website| site)?$/, "");
  // Editorial suffixes do not authorize a different edition or sequel. Only
  // the exact known product name (or an explicit alias) may precede them.
  return (
    product !== normalize(lead) &&
    [expected, ...aliases].some((name) => {
      const identity = normalize(name).replace(/ \d{4}$/, "");
      return identity !== "" && product === identity;
    })
  );
}

export function wikipediaArticleMatches(
  expectedQid,
  page,
  responseRedirects = [],
) {
  if (
    !/^Q\d+$/.test(expectedQid || "") ||
    !page ||
    typeof page !== "object" ||
    "missing" in page ||
    "invalid" in page ||
    page.pageid === -1 ||
    !Array.isArray(responseRedirects)
  )
    return false;
  const linkedQid = page.pageprops?.wikibase_item;
  if (linkedQid !== undefined) return linkedQid === expectedQid;
  // The requested title came from this entity's sitelink. A redirect can move
  // to a franchise/collection article, so it additionally needs QID evidence.
  return responseRedirects.length === 0;
}

export function wikipediaImageUsable(width, height, url) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return false;
  if (Math.min(width, height) >= 160) return true;
  if (width < 300 || height < 64 || width <= height || width / height > 6)
    return false;
  try {
    // A logo directory or query parameter is not evidence about this image.
    const filename = decodeURIComponent(new URL(url).pathname.split("/").at(-1));
    return /(?:^|[\s_.-])(?:logo|wordmark)(?:[\s_.-]|$)/i.test(filename);
  } catch {
    return false;
  }
}

export function officialSynopsisMatches(
  expected,
  pageTitle,
  text,
  aliases = [],
) {
  if (
    !normalize(pageTitle) ||
    !officialPageMatches(expected, pageTitle, aliases) ||
    typeof text !== "string" ||
    !text.trim()
  )
    return false;
  const summary = normalize(text);
  // Reject a narrow portal-navigation pattern, not words such as "world", "news",
  // "series" or "games" on their own: these also occur in legitimate game stories.
  const portalIntroduction =
    /^(?:(?:explore|discover) the (?:world|universe) of|(?:explore|descubra) o (?:mundo|universo) de|(?:the )?official (?:site|website) (?:for|of)|(?:o )?(?:site|portal) oficial (?:de|do|da))\b/.test(
      summary,
    );
  const catalogAndNews =
    /\b(?:(?:games|titles) (?:and )?(?:news|updates)|(?:news|updates) (?:and )?(?:games|titles)|(?:jogos|titulos) (?:e )?(?:noticias|novidades)|(?:noticias|novidades) (?:e )?(?:jogos|titulos))\b/.test(
      summary,
    );
  return !(portalIntroduction && catalogAndNews);
}

export function metadataPatch(
  game,
  entity,
  label,
  at = new Date().toISOString(),
) {
  const releases = releaseRows(entity, label);
  const derived = releaseYear(releases);
  // A full release always wins; the earliest publication date only fills a missing year.
  const year =
    derived && (derived.basis === "full-release" || !game.release_year)
      ? derived.year
      : null;
  const patch = {
    releases,
    provenance: {
      ...game.provenance,
      metadataCheckedAt: at,
      releaseYear: year
        ? RELEASE_YEAR_BASIS[derived.basis]
        : game.provenance.releaseYear ||
          "Ano da ficha básica de 08/09; não deduzido de datas sem contexto",
    },
  };
  if (year) {
    patch.release_year = year;
    if (year !== game.release_year) markDerivedYear(patch.provenance, derived, game.release_year, at);
  }
  for (const [field, property] of [
    ["platforms", "P400"],
    ["genres", "P136"],
    ["developers", "P178"],
  ]) {
    const names = values(entity, property).map((v) => label(v.id));
    if (names.length) patch[field] = [...new Set(names)];
  }
  // No media or synopsis keys: missing source fields cannot erase accepted content.
  return patch;
}
