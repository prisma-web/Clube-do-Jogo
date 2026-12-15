import { isIP } from "node:net";
import { announcementDate, partialDate, periodEnd, releaseDate, releaseDates } from "../../packages/domain/src/release-date.ts";
import { shiftDay } from "../../packages/domain/src/dates.ts";
import { catalogPopularity } from "../../packages/domain/src/catalog-popularity.ts";
import { values, releaseRows, announcementRows, unknownReleaseDate, sitelinkCount } from "../catalog-pilot/model.mjs";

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
export function releaseYear(releases) {
  const { dates, full } = releaseDates(releases || []);
  return dates.length
    ? {
        year: Math.min(...dates.map((date) => Number(date.slice(0, 4)))),
        basis: full ? "full-release" : "earliest-publication",
      }
    : null;
}
export const RELEASE_YEAR_BASIS = {
  "full-release":
    "Wikidata: evento explicitamente qualificado como lançamento completo",
  "earliest-publication":
    "Wikidata: data de publicação (P577) mais antiga, sem qualificador de pré-lançamento",
};
export function markDerivedYear(provenance, derived, previous, at = new Date().toISOString()) {
  const original = provenance.releaseYearDerived ? provenance.releaseYearDerived.previous : previous;
  if (derived.basis === "earliest-publication")
    provenance.releaseYearDerived = { year: derived.year, previous: original ?? null, basis: derived.basis, at };
  else delete provenance.releaseYearDerived;
  return provenance;
}

export const RELEASE_MOVE_MAX_YEARS = 5;
const RELEASE_MOVES_KEPT = 10;

export function nextReleaseYear(previous, derived, { pending = false, today = new Date().toISOString().slice(0, 10) } = {}) {
  const current = Number(today.slice(0, 4));
  if (!derived) {
    if (pending && Number.isInteger(previous))
      return { year: previous, moved: false, rejected: { year: null, reason: "Wikidata deixou de informar a data de lançamento" } };
    return { year: previous ?? null, moved: false };
  }
  if (derived.year === previous) return { year: previous, basis: derived.basis, moved: false };
  if (!previous || derived.basis === "full-release") return { year: derived.year, basis: derived.basis, moved: true };
  if (previous < current - 1 && derived.year < current - 1) return { year: previous, moved: false };
  if (Math.abs(derived.year - previous) > RELEASE_MOVE_MAX_YEARS)
    return { year: previous, moved: false, rejected: { year: derived.year, reason: `mudança de mais de ${RELEASE_MOVE_MAX_YEARS} anos` } };
  return { year: derived.year, basis: derived.basis, moved: true };
}

export const ANNOUNCED_UNDATED_MAX_YEARS = 3;
const EARLY_ACCESS = /acesso antecipado|early access/i;

export function firstPlayableDate(releases) {
  const usable = (releases || []).filter((release) => release.rank !== "deprecated");
  return [
    ...releaseDates(usable).dates,
    ...usable.filter((release) => EARLY_ACCESS.test(release.event || "")).flatMap(partialDate),
  ].sort()[0] ?? null;
}

export function releasePending(entity, releases, today = new Date().toISOString().slice(0, 10)) {
  if (releaseDates(releases).dates.length) return false;
  const playable = firstPlayableDate(releases);
  if (playable && periodEnd(playable) <= periodEnd(today)) return false;
  const announced = announcementDate(announcementRows(entity));
  if (!announced) return unknownReleaseDate(entity);
  return announced <= today && announced >= shiftDay(today, -365 * ANNOUNCED_UNDATED_MAX_YEARS);
}

export function createdFallbackApplies(created, releases) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(created || "")) return false;
  const first = firstPlayableDate(releases);
  return !first || created.slice(0, 10) < first;
}

export function announcementFor(entity, releases, created = null) {
  const at = announcementDate(announcementRows(entity));
  if (at) return { at, source: "wikidata-p6949" };
  if (created && createdFallbackApplies(created, releases)) return { at: created.slice(0, 10), source: "wikidata-created" };
  return null;
}

export function recordReleaseMove(provenance, from, to, basis, at) {
  provenance.releaseMoves = [...(provenance.releaseMoves || []), { from, to, basis, at }].slice(-RELEASE_MOVES_KEPT);
  return provenance;
}

export const projectionFingerprint = (game) =>
  JSON.stringify([
    game.title,
    game.aliases,
    game.description,
    game.platforms,
    game.genres,
    game.release_year,
    releaseDate(game.releases || [], game.release_year ?? null),
    game.releasePending === true,
    game.announcement?.at ?? null,
    game.announcement?.source ?? null,
    game.image_url,
    game.trailer_url,
    game.screenshot_urls,
    game.provenance?.cover?.url,
  ]);

const releaseOf = (releases, year) => ({ year: year ?? null, date: releaseDate(releases || [], year ?? null) });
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
  const lead = String(pageTitle || "")
    .split(/\s[|–—]\s|\s-\s/)[0]
    .trim();
  if (compatibleTitle(expected, lead, aliases)) return true;
  const product = normalize(lead).replace(/ official(?: website| site)?$/, "");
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
  return responseRedirects.length === 0;
}

export function wikipediaImageUsable(width, height, url) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return false;
  if (Math.min(width, height) >= 160) return true;
  if (width < 300 || height < 64 || width <= height || width / height > 6)
    return false;
  try {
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
  { created = null } = {},
) {
  const releases = releaseRows(entity, label);
  const derived = releaseYear(releases);
  const pending = releasePending(entity, releases, at.slice(0, 10));
  const decision = nextReleaseYear(game.release_year ?? null, derived, { pending, today: at.slice(0, 10) });
  const announcement = announcementFor(entity, releases, created);
  const basis = decision.moved
    ? decision.basis
    : derived?.basis === "full-release" && derived.year === decision.year
      ? "full-release"
      : null;
  const patch = {
    releases,
    releasePending: pending,
    popularity: catalogPopularity({ sitelinks: sitelinkCount(entity) }),
    announcement: announcement ? { ...announcement, checkedAt: at } : null,
    provenance: {
      ...game.provenance,
      metadataCheckedAt: at,
      releaseYear: basis
        ? RELEASE_YEAR_BASIS[basis]
        : game.provenance.releaseYear ||
          "Ano da ficha básica de 08/09; não deduzido de datas sem contexto",
    },
  };
  if (decision.rejected) patch.provenance.releaseMoveRejected = { ...decision.rejected, at };
  if (decision.moved) {
    patch.release_year = decision.year;
    markDerivedYear(patch.provenance, derived, game.release_year, at);
  }
  const before = releaseOf(game.releases, game.release_year);
  const after = releaseOf(releases, decision.year);
  if (game.provenance?.metadataCheckedAt && (before.year !== after.year || before.date !== after.date))
    recordReleaseMove(patch.provenance, before, after, decision.basis || "same-year", at);
  for (const [field, property] of [
    ["platforms", "P400"],
    ["genres", "P136"],
    ["developers", "P178"],
  ]) {
    const names = values(entity, property).map((v) => label(v.id));
    if (names.length) patch[field] = [...new Set(names)];
  }
  return patch;
}
