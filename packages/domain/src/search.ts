export const CATALOG_EDGE_MAX_QUERY_LENGTH = 120;

export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2][j - 2] + 1);
      rows[i][j] = value;
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}

const typos = (length: number) => (length < 4 ? 0 : length < 7 ? 1 : 2);

function nearWord(token: string, words: string[]) {
  const allowed = typos(token.length);
  if (!allowed) return null;
  let best = Infinity;
  for (const word of words) {
    const whole = distance(token, word, allowed);
    if (whole <= allowed) best = Math.min(best, whole);
    if (word.length > token.length) {
      const start = distance(token, word.slice(0, token.length), allowed);
      if (start <= allowed) best = Math.min(best, start + 0.5);
    }
  }
  return Number.isFinite(best) ? best : null;
}

const initials = (words: string[]) => words.map((word) => word[0]).join("");

const VARIANT_PENALTY = 0.05;

const NUMERAL_MAX = 30;
const ROMAN_UNITS = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"];
const roman = (n: number) => "x".repeat(Math.floor(n / 10)) + ROMAN_UNITS[n % 10];
const ARABIC = new Map(Array.from({ length: NUMERAL_MAX }, (_, k) => [roman(k + 1), String(k + 1)]));

function numeralSwap(token: string) {
  if (/^[1-9][0-9]?$/.test(token) && Number(token) >= 2 && Number(token) <= NUMERAL_MAX) return roman(Number(token));
  return token.length > 1 ? ARABIC.get(token) ?? null : null;
}

export type SearchQuery = { text: string; tokens: string[]; prefix: string; inner: string };

export function searchQueries(normalized: string): SearchQuery[] {
  const tokens = normalized.split(" ");
  const queries = [{ text: normalized, tokens, prefix: normalized, inner: normalized }];
  const swapped = tokens.map(numeralSwap);
  if (swapped.every((word) => word === null)) return queries;
  const text = tokens.map((token, i) => swapped[i] ?? token).join(" ");
  const first = swapped[0] === null ? "" : " ";
  const last = swapped.at(-1) === null ? "" : " ";
  const variant = tokens.map((token, i) => (swapped[i] === null ? token : `${swapped[i]} `));
  return [...queries, { text, tokens: variant, prefix: text + last, inner: first + text + last }];
}

function queryRank(query: SearchQuery, n: string, words: string[], alias: boolean) {
  const padded = ` ${n} `;
  const starts = (token: string) => padded.includes(` ${token}`);
  if (n === query.text) return 0;
  if (!alias && `${n} `.startsWith(query.prefix)) return 1;
  if (query.tokens.every(starts)) return 2;
  if (padded.includes(query.inner)) return 3;
  if (!query.inner.includes(" ") && query.text.length >= 2 && initials(words).startsWith(query.text)) return 3;
  let typosFound = 0;
  const near = query.tokens.every((token) => {
    if (starts(token)) return true;
    if (token.endsWith(" ")) return false;
    const found = nearWord(token, words);
    typosFound += found ?? 0;
    return found !== null;
  });
  return near ? 4 + typosFound / 10 : null;
}

export function searchRank(query: string, names: readonly string[]): number | null {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const queries = searchQueries(q);
  let best: number | null = null;
  names.forEach((name, index) => {
    const n = normalizeSearch(name);
    if (!n) return;
    const words = n.split(" ");
    queries.forEach((query, variant) => {
      const found = queryRank(query, n, words, index > 0);
      const tier = found === null ? null : found + (variant ? VARIANT_PENALTY : 0);
      if (tier !== null && (best === null || tier < best)) best = tier;
    });
  });
  return best;
}

const ACCENTED = "áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż";
const PLAIN = "aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz";

const PLAIN_LETTER = new Map([...ACCENTED].map((letter, index) => [letter, PLAIN[index]]));

export function searchKey(value: string) {
  return [...value.toLowerCase()].map((letter) => PLAIN_LETTER.get(letter) ?? letter).join("").replace(/[^a-z0-9]+/g, " ").trim();
}

export function matchesSearch(text: string, search: string) {
  if (!search.trim()) return true;
  const words = searchKey(search);
  const searched = ` ${searchKey(text)}`;
  return words !== "" && words.split(" ").every((word) => searched.includes(` ${word}`));
}

const accentsSql = (column: string) => `translate(lower(${column}), '${ACCENTED}', '${PLAIN}')`;
const wordsSql = (folded: string) => `btrim(regexp_replace(${folded}, '[^a-z0-9]+', ' ', 'g'))`;

export function normalizedSql(column: string) {
  return wordsSql(accentsSql(column));
}

export function foldedSql(column: string) {
  return `(CASE WHEN octet_length(${column})=length(${column}) THEN lower(${column}) ELSE ${accentsSql(column)} END)`;
}

export function quickNormalizedSql(column: string) {
  return wordsSql(foldedSql(column));
}

export function acronymSql(normalized: string) {
  return `regexp_replace(${normalized}, '([a-z0-9])[a-z0-9]*\\s*', '\\1', 'g')`;
}

export type SearchQuerySql = Record<keyof SearchQuery, string>;

export function searchQueriesSql(normalized: string, param: (value: unknown, cast: string) => string): SearchQuerySql[] {
  return searchQueries(normalized).map((query) => {
    const text = param(query.text, "text");
    const same = (value: string) => (value === query.text ? text : param(value, "text"));
    const prefix = same(query.prefix);
    return { text, tokens: param(query.tokens, "text[]"), prefix, inner: query.inner === query.prefix ? prefix : same(query.inner) };
  });
}

export function catalogRankSql(title: string, aliases: string, queries: SearchQuerySql[]) {
  return normalizedRankSql(normalizedSql(title), aliases, normalizedSql("al"), queries);
}

export function normalizedRankSql(t: string, aliases: string, a: string, queries: SearchQuerySql[]) {
  const ranks = queries.map((query, variant) => (variant ? `(${queryRankSql(t, aliases, a, query)}) + ${VARIANT_PENALTY}` : queryRankSql(t, aliases, a, query)));
  return ranks.length === 1 ? ranks[0] : `LEAST(${ranks.join(", ")})`;
}

function queryRankSql(t: string, aliases: string, a: string, { text: q, tokens, prefix, inner }: SearchQuerySql) {
  const padded = (name: string) => `(' ' || ${name} || ' ')`;
  const words = (name: string) =>
    `NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w WHERE ${padded(name)} NOT LIKE '% ' || w || '%')`;
  return `CASE
    WHEN ${t} = ${q} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${a} = ${q}) THEN 0
    WHEN (${t} || ' ') LIKE ${prefix} || '%' THEN 1
    WHEN ${words(t)} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${words(a)}) THEN 2
    WHEN ${padded(t)} LIKE '%' || ${inner} || '%' OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${padded(a)} LIKE '%' || ${inner} || '%') THEN 3
    WHEN length(${q}) >= 2 AND position(' ' IN ${inner}) = 0 AND left(${t}, 1) = left(${q}, 1)
      AND ${acronymSql(t)} LIKE ${q} || '%' THEN 3
    WHEN length(${q}) >= 4 AND NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w
        WHERE ${padded(t)} NOT LIKE '% ' || w || '%' AND (length(w) < 4 OR right(w, 1) = ' ' OR strict_word_similarity(w, ${t}) < 0.38))
      THEN 5 - strict_word_similarity(${q}, ${t})
  END`;
}
