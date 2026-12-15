import type { CatalogClient } from "@clube/catalog-contracts";
import { genrePatterns, platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import { dayKey, shiftDay } from "@clube-do-jogo/domain/dates";
import { periodEnd, releaseSql } from "@clube-do-jogo/domain/release-date";
import { ANNOUNCEMENT_WINDOW_DAYS, announcementSql } from "@clube-do-jogo/domain/announcement";
import { popularityOrderSql } from "@clube-do-jogo/domain/catalog-popularity";
import { acronymSql, foldedSql, normalizeSearch, normalizedRankSql, normalizedSql, quickNormalizedSql, searchQueries, searchQueriesSql } from "@clube-do-jogo/domain/search";

export type CatalogSearchOptions = NonNullable<Parameters<CatalogClient["search"]>[1]>;

const RELEASE = releaseSql("p.payload");
const ANNOUNCED = announcementSql("p.payload");
const ALIAS_SLOTS = 8;
const TITLE = normalizedSql("i.title");
const ALIASES = normalizedSql(Array.from({ length: ALIAS_SLOTS }, (_, k) => `coalesce(i.aliases[${k + 1}],'')`).join("||' '||"));

const longest = (words: string[]) => words.reduce((best, word) => (word.length > best.length ? word : best), "");
const trigrams = (word: string) => [...new Set(Array.from({ length: word.length - 2 }, (_, i) => word.slice(i, i + 3)))];

function orderFor(sort: CatalogSearchOptions["sort"], browsing = false) {
  const popular = browsing ? popularityOrderSql("i") : "i.priority DESC";
  if (sort === "rated") return "(p.payload->>'average_rating')::numeric DESC NULLS LAST,i.priority DESC";
  if (sort === "recent") return `${RELEASE.starts} DESC NULLS LAST,i.priority DESC`;
  if (sort === "anticipated") return `${RELEASE.upcoming},${popular}`;
  if (sort === "announced") return `${ANNOUNCED.at} DESC,${popular}`;
  return "i.priority DESC";
}

type Param = (value: unknown, cast: string) => string;

function candidates(query: string, normalized: string, like: string, param: Param): string[] | null {
  const text = (value: string) => param(value, "text");
  const tokens = normalized.split(" ");
  const word = longest(tokens.filter((token) => /^[a-z0-9]+$/.test(token)));
  const run = longest(query.match(/[A-Za-z0-9]+/g) ?? []).toLowerCase();
  if (word.length < 3 || run.length < 3) return tokens.every((token) => token.length < 4) ? shortCandidates(tokens, like, param) : null;
  const end = word.slice(-2);
  return [
    word.length < 4
      ? `${TITLE} LIKE ${text(`%${word}%`)}`
      : `${TITLE} ~ ${text([...trigrams(word), `${end} `].join("|"))} OR ${TITLE} LIKE ${text(`%${end}`)}`,
    tokens.length === 1 ? `${acronymSql(TITLE)} LIKE ${text(`${word}%`)}` : "",
    `i.title ILIKE ${like}`,
    `${ALIASES} LIKE ${text(`%${word}%`)}`,
    `${ALIASES} LIKE ${text(`%${run}%`)}`,
    `i.id=ANY(ARRAY(SELECT x.id FROM catalog_index x WHERE cardinality(x.aliases)>${ALIAS_SLOTS} OR array_lower(x.aliases,1)<>1 OR array_ndims(x.aliases)<>1))`,
    "i.id=ANY(ARRAY(SELECT game_id FROM ext))",
  ].filter(Boolean);
}

function shortCandidates(tokens: string[], like: string, param: Param) {
  const parts = param(tokens.map((token) => `%${token}%`), "text[]");
  return [
    "i.id=ANY(ARRAY(SELECT game_id FROM ext))",
    tokens.length === 1 && tokens[0].length > 1
      ? `i.id=ANY(ARRAY(SELECT x.id FROM catalog_index x WHERE ${acronymSql(normalizedSql("x.title"))} LIKE ${param(`${tokens[0]}%`, "text")}))`
      : "",
    `${foldedSql("i.title")} LIKE ALL(${parts})`,
    `i.title ILIKE ${like}`,
    `EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a IS NULL OR ${foldedSql("a")} LIKE ALL(${parts}) OR a ILIKE ${like})`,
  ].filter(Boolean);
}

function shortlist(query: string, normalized: string, like: string, param: Param) {
  const variants = searchQueries(normalized).map((variant, i) => [i ? variant.text : query, variant.text] as const);
  if (variants.some(([raw, text]) => candidates(raw, text, like, () => "") === null)) return "";
  const bound = new Map<string, string>();
  const key = (value: unknown, cast: string) => `${cast}:${JSON.stringify(value)}`;
  const record: Param = (value, cast) => {
    const placeholder = param(value, cast);
    if (!bound.has(key(value, cast))) bound.set(key(value, cast), placeholder);
    return placeholder;
  };
  const reuse: Param = (value, cast) => bound.get(key(value, cast)) ?? record(value, cast);
  const parts = variants.flatMap(([raw, text], i) => candidates(raw, text, like, i ? reuse : record) ?? []);
  return [...new Set(parts)].join(" OR ");
}

export function catalogSearchSql(query: string, options: CatalogSearchOptions = {}, today = new Date()) {
  const values: unknown[] = [];
  const param = (value: unknown, cast: string) => {
    values.push(value);
    return `$${values.length}::${cast}`;
  };
  const trimmed = query.trim();
  const normalized = normalizeSearch(query);
  const end = () => param(periodEnd(dayKey(today)), "text");
  const filters = [
    options.genre
      ? `EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'genres') g WHERE g ILIKE ANY(${param(genrePatterns(options.genre).map((g) => `%${g}%`), "text[]")}))`
      : "",
    options.platform
      ? `EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.payload->'platforms') g WHERE g ILIKE ANY(${param(platformCatalog.find((p) => p.name === options.platform)?.aliases || [options.platform], "text[]")}))`
      : "",
    options.year ? `(p.payload->>'release_year')::int=${param(options.year, "int")}` : "",
    options.sort === "anticipated" ? `${RELEASE.upcoming}>${end()}` : "",
    options.sort === "announced"
      ? ANNOUNCED.within(param(dayKey(today), "text"), param(shiftDay(dayKey(today), -(options.announcedWithinDays ?? ANNOUNCEMENT_WINDOW_DAYS.list)), "text"))
      : "",
    options.sort === "recent" && !normalized && !options.year ? `${RELEASE.ends}<=${end()}` : "",
  ].filter(Boolean);

  const limit = param(Math.floor(Math.min(40, Math.max(1, options.limit || 24))), "int");
  const offset = param(Math.floor(Math.max(0, options.offset || 0)), "int");
  const where = filters.map((filter) => ` AND ${filter}`).join("");
  const order = `${orderFor(options.sort)},p.id LIMIT ${limit} OFFSET ${offset}`;
  if (!trimmed) {
    const text = `SELECT p.payload FROM published_games p JOIN catalog_index i ON i.id=p.id
    WHERE p.listed${where}
    ORDER BY ${orderFor(options.sort, true)},p.id LIMIT ${limit} OFFSET ${offset}`;
    return { text, values };
  }
  const raw = param(trimmed, "text");
  const like = param(`%${query.replace(/[\\%_]/g, "\\$&")}%`, "text");
  const shortlisted = normalized ? shortlist(query, normalized, like, param) : "";
  const rank = normalized ? normalizedRankSql("n.nt", "n.na", "al", searchQueriesSql(normalized, param)) : "0";
  const text = `WITH ext AS MATERIALIZED (SELECT e.game_id FROM external_game_ids e
      WHERE (e.external_id=${raw} OR e.external_id=substr(${raw},strpos(${raw},':')+1))
        AND (e.external_id=${raw} OR e.provider||':'||e.external_id=${raw})),
    n AS MATERIALIZED (SELECT i.id, i.title, i.aliases, i.priority${normalized ? `, ${quickNormalizedSql("i.title")} AS nt,
      ARRAY(SELECT ${quickNormalizedSql("al")} FROM unnest(i.aliases) al) AS na` : ""} FROM catalog_index i${shortlisted ? `
      WHERE ${shortlisted}` : ""}),
    r AS MATERIALIZED (SELECT s.id, s.priority, s.rank, s.external FROM (
      SELECT n.id, n.priority, ${rank} AS rank, n.id IN (SELECT game_id FROM ext) AS external,
        n.title ILIKE ${like} OR EXISTS(SELECT 1 FROM unnest(n.aliases) a WHERE a ILIKE ${like}) AS raw FROM n${normalized ? " OFFSET 0" : ""}
    ) s WHERE s.rank IS NOT NULL OR s.external OR s.raw)
    SELECT p.payload FROM r i
    CROSS JOIN LATERAL (SELECT p.id, p.payload FROM published_games p WHERE p.id=i.id AND p.listed${where} LIMIT 1) p
    ORDER BY CASE WHEN i.external THEN 0 ELSE COALESCE(i.rank,3) END,${order}`;
  return { text, values };
}
