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

export function catalogRankSql(title: string, aliases: string, q: string, tokens: string) {
  return normalizedRankSql(normalizedSql(title), aliases, normalizedSql("al"), q, tokens);
}

export function normalizedRankSql(t: string, aliases: string, a: string, q: string, tokens: string) {
  const words = (name: string) =>
    `NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w WHERE (' ' || ${name}) NOT LIKE '% ' || w || '%')`;
  return `CASE
    WHEN ${t} = ${q} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${a} = ${q}) THEN 0
    WHEN ${t} LIKE ${q} || '%' THEN 1
    WHEN ${words(t)} OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${words(a)}) THEN 2
    WHEN ${t} LIKE '%' || ${q} || '%' OR EXISTS (SELECT 1 FROM unnest(${aliases}) al WHERE ${a} LIKE '%' || ${q} || '%') THEN 3
    WHEN length(${q}) >= 2 AND position(' ' IN ${q}) = 0 AND left(${t}, 1) = left(${q}, 1)
      AND ${acronymSql(t)} LIKE ${q} || '%' THEN 3
    WHEN length(${q}) >= 4 AND NOT EXISTS (SELECT 1 FROM unnest(${tokens}::text[]) w
        WHERE (' ' || ${t}) NOT LIKE '% ' || w || '%' AND (length(w) < 4 OR strict_word_similarity(w, ${t}) < 0.38))
      THEN 5 - strict_word_similarity(${q}, ${t})
  END`;
}
