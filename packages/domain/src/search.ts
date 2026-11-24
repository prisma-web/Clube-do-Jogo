/**
 * How well a game's name matches what was typed, for the catalog search (Explorar, the game picker). Lower is
 * better; null = no match. Accent-, case- and punctuation-insensitive ("pokemon" finds "Pokémon", "zelda ocarina"
 * finds "The Legend of Zelda: Ocarina of Time"). The tiers:
 *
 *   0  the whole title (or an alternative title) is the query
 *   1  the title starts with the query                                ("Port" → Portal, Portal 2)
 *   2  every word typed starts a word of the title or of an alias      ("Port" → Portable Ops; "zel oca")
 *   3  the query appears anywhere in the title or an alias            ("port" → Sports),
 *      or it is the title's initials                                  ("gta" → Grand Theft Auto)
 *   4+ close enough: a typo or two in a word, closer first            ("portla" → Portal)
 *
 * Ties keep the caller's order (popularity, rating, year). `catalogRankSql` is the same rule for the Postgres
 * catalog (apps/web/src/lib/catalog.ts); the local file catalog uses `searchRank`. Keep the two in step.
 */

/** Lower case, no accents, every run of punctuation or spaces as one space. */
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Optimal string alignment distance (Levenshtein plus swapped neighbours), stopping early past `max`. */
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

/** Typos allowed in a word of this length: none below 4 letters, one up to 6, two from 7. */
const typos = (length: number) => (length < 4 ? 0 : length < 7 ? 1 : 2);

/**
 * How many typos away a typed word is from the closest word of the name; matching only a word's beginning (the word
 * may still be being typed) counts half a typo more, so "portla" is Portal before Portrait. null = too far.
 */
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

/** The first letters of the name's words ("grand theft auto v" → "gtav"). */
const initials = (words: string[]) => words.map((word) => word[0]).join("");

/** The tier of the best of the names (title first, then alternative titles) for a normalized query. */
export function searchRank(query: string, names: readonly string[]): number | null {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const tokens = q.split(" ");
  let best: number | null = null;
  names.forEach((name, index) => {
    const n = normalizeSearch(name);
    if (!n) return;
    const words = n.split(" ");
    const alias = index > 0;
    let tier: number | null = null;
    if (n === q) tier = 0;
    else if (!alias && n.startsWith(q)) tier = 1;
    else if (tokens.every((token) => words.some((word) => word.startsWith(token)))) tier = 2;
    else if (n.includes(q) || (tokens.length === 1 && q.length >= 2 && initials(words).startsWith(q))) tier = 3;
    else {
      let typosFound = 0;
      const near = tokens.every((token) => {
        if (words.some((word) => word.startsWith(token))) return true;
        const found = nearWord(token, words);
        typosFound += found ?? 0;
        return found !== null;
      });
      if (near) tier = 4 + typosFound / 10;
    }
    if (tier !== null && (best === null || tier < best)) best = tier;
  });
  return best;
}

/** The accents `normalizeSearch` removes, for SQL's `translate()` (Postgres has no `unaccent` in the catalog). */
const ACCENTED = "áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż";
const PLAIN = "aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz";

/** SQL for a column normalized like `normalizeSearch` (lower case, no accents, punctuation → one space). */
export function normalizedSql(column: string) {
  return `btrim(regexp_replace(translate(lower(${column}), '${ACCENTED}', '${PLAIN}'), '[^a-z0-9]+', ' ', 'g'))`;
}

/**
 * The tier as a SQL expression (NULL = no match), for a title column, an aliases array column and two parameters:
 * `$q` the normalized query and `$tokens` its words (text[]). Tier 4+ uses pg_trgm's strict word similarity (the
 * closer, the lower), as `searchRank` uses the typo count.
 */
export function catalogRankSql(title: string, aliases: string, q: string, tokens: string) {
  const t = normalizedSql(title);
  const a = normalizedSql("al");
  const words = (name: string) =>
    `NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w WHERE (' ' || ${name}) NOT LIKE '% ' || w || '%')`;
  return `CASE
    WHEN ${t} = ${q} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${a} = ${q}) THEN 0
    WHEN ${t} LIKE ${q} || '%' THEN 1
    WHEN ${words(t)} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${words(a)}) THEN 2
    WHEN ${t} LIKE '%' || ${q} || '%' OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${a} LIKE '%' || ${q} || '%') THEN 3
    WHEN length(${q}) >= 2 AND position(' ' IN ${q}) = 0
      AND regexp_replace(${t}, '([a-z0-9])[a-z0-9]*\\s*', '\\1', 'g') LIKE ${q} || '%' THEN 3
    WHEN length(${q}) >= 4 AND NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w
        WHERE (' ' || ${t}) NOT LIKE '% ' || w || '%' AND (length(w) < 4 OR strict_word_similarity(w, ${t}) < 0.38))
      THEN 5 - strict_word_similarity(${q}, ${t})
  END`;
}
