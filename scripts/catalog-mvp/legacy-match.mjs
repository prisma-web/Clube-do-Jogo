// Production games (IGDB-based `games` table) → CGDB identities. Pure functions; the I/O,
// the network identity pass and the catalog writes live in legacy-reconcile.mjs.
//
// Order of evidence, strongest first:
//   override        reviewed decision in legacy-overrides.json (method "editorial" or "reviewed")
//   legacy          a CGDB legacy record that carries this IGDB id
//   igdb-id         the IGDB numeric id stored on the CGDB game's Wikidata item (P5794 → P9043)
//   igdb-wikidata   the same, found on Wikidata for a game CGDB has not collected yet (→ add)
//   title           same normalized title/alias/label, with year (±1) or platform evidence
//   edition-bundle  one edition of a CGDB pair ("Pokémon X" → "Pokémon X and Y")
//   variant         "Version", "Definitive/Special/… Edition", "Marvel's …" stripped
//   index-title     same title in the priority index (known Wikidata identity, → add)
//   wikipedia-title English Wikipedia article of that exact title (identity checked, → add)
//   remaster-entry  "HD", "Remastered", "Reroll"… whose original CGDB entry lists the
//                   production platforms (CGDB treats them as one game); only after the
//                   remaster had no identity of its own
// Different games are never merged: a title match needs the year within one year or a shared
// platform, and two equally good candidates are left for review instead of guessed.
import { normalize } from "../catalog-pilot/model.mjs";

const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16 };

/** Normalized title: no accents, apostrophes or "(2008 video game)", "&" = "and", II = 2. */
export function titleKey(text) {
  const plain = String(text || "")
    .replace(/\s*\((?:\d{4}[^)]*|video ?game|jogo eletr[oô]nico|jogo)\)\s*$/i, "")
    .replace(/[’'`´]/g, "")
    .replace(/&/g, " and ");
  return normalize(plain).replace(/\b(ii|iii|iv|vi|vii|viii|ix|xi|xii|xiii|xiv|xv|xvi)\b/g, (m) => String(ROMAN[m]));
}

const EDITION_SUFFIXES = [
  "definitive edition", "special edition", "complete edition", "ultimate edition", "deluxe edition",
  "gold edition", "enhanced edition", "legendary edition", "anniversary edition", "standard edition",
  "game of the year edition", "goty edition", "goty", "directors cut", "the directors cut", "final cut",
  "the final cut", "complete", "remix",
];
const REMASTER_SUFFIXES = [
  "hd remaster", "hd remastered", "hd", "remastered", "remaster", "reroll", "repop", "re elected",
  "resynced", "classic", "mega mix", "anniversary", "reloaded",
];
const PREFIXES = ["marvels ", "tom clancys ", "sid meiers ", "disneys ", "disney pixar ", "dc "];

const stripSuffix = (key, list) => {
  for (const suffix of list)
    if (key.endsWith(" " + suffix) && key.length > suffix.length + 3) return key.slice(0, -suffix.length - 1).trim();
  return null;
};

/** Other spellings of a production title, each with the rule that produced it. */
export function titleVariants(title) {
  const key = titleKey(title);
  const out = [];
  const add = (value, kind) => {
    if (value && value !== key && !out.some((v) => v.key === value)) out.push({ key: value, kind });
  };
  const version = key.endsWith(" version") && key.split(" ").length >= 3 ? key.slice(0, -8) : null;
  add(version, "version");
  for (const base of [key, version].filter(Boolean)) {
    add(stripSuffix(base, EDITION_SUFFIXES), "edition");
    for (const prefix of PREFIXES) if (base.startsWith(prefix)) add(base.slice(prefix.length), "prefix");
  }
  // "Pokémon Scarlet and Pokémon Violet": same game pair as "Pokémon Scarlet and Violet".
  const pair = /^(.+?) and (.+)$/.exec(key);
  if (pair) {
    const head = pair[1].split(" ")[0];
    if (pair[2].startsWith(head + " ")) add(`${pair[1]} and ${pair[2].slice(head.length + 1)}`, "pair");
  }
  return out;
}
/** Remaster spellings, tried last (a remaster with its own identity maps to that). */
export function remasterVariants(title) {
  const key = titleKey(title);
  const base = stripSuffix(key, REMASTER_SUFFIXES);
  return base ? [{ key: base, kind: "remaster" }] : [];
}

// IGDB and Wikidata (pt labels) name the same platforms differently.
const PLATFORM_ALIASES = {
  "pc microsoft windows": "windows", "microsoft windows": "windows", "computador pessoal": "windows", "dos": "windows",
  "mac": "mac", "macos": "mac", "mac os classic": "mac", "os x": "mac",
  "xbox series x s": "xbox series", "xbox series x e series s": "xbox series", "xbox series x and series s": "xbox series",
  "playstation": "ps1", "playstation 2": "ps2", "playstation 3": "ps3", "playstation 4": "ps4", "playstation 5": "ps5",
  "playstation portable": "psp", "playstation vita": "vita",
  "web browser": "browser", "navegador": "browser", "navegador web": "browser",
  "legacy mobile device": "mobile legacy", "java me": "mobile legacy", "telemovel": "mobile legacy",
  "maquina virtual java": "mobile legacy", "plataforma java": "mobile legacy",
  "super famicom": "snes", "super nintendo entertainment system": "snes",
  "new nintendo 3ds": "3ds", "nintendo 3ds": "3ds", "nintendo ds": "ds",
  "nintendo entertainment system": "nes", "famicom": "nes", "sega genesis": "genesis", "mega drive": "genesis",
  "arcade": "arcade", "arcade game": "arcade", "ios": "ios", "ipados": "ios",
};
export function platformTokens(platforms) {
  return new Set((platforms || []).map((p) => {
    const key = normalize(p);
    return PLATFORM_ALIASES[key] || key;
  }).filter(Boolean));
}

const yearOf = (value) => (Number.isInteger(Number(value)) && Number(value) > 1900 ? Number(value) : null);

/**
 * Candidate records keyed for lookup. `entries` are CGDB games (`source: "cgdb"`) or priority
 * index rows not collected yet (`source: "index"`), each with
 * { id, qid, title, year, platforms, names[], editions[], igdb[], legacyIgdb[], readiness }.
 */
export function buildIndex(entries) {
  const byName = new Map(), byEdition = new Map(), byIgdb = new Map(), byLegacy = new Map(), byQid = new Map();
  const push = (map, key, entry) => {
    if (!key) return;
    const list = map.get(key) || [];
    if (!list.includes(entry)) list.push(entry);
    map.set(key, list);
  };
  for (const entry of entries) {
    entry.platformSet = platformTokens(entry.platforms);
    for (const name of [entry.title, ...(entry.names || [])]) push(byName, titleKey(name), entry);
    for (const name of entry.editions || []) push(byEdition, titleKey(name), entry);
    for (const id of entry.igdb || []) push(byIgdb, String(id), entry);
    for (const id of entry.legacyIgdb || []) push(byLegacy, String(id), entry);
    for (const qid of [entry.qid, ...(entry.formerQids || [])]) if (qid) byQid.set(qid, entry);
  }
  return { entries, byName, byEdition, byIgdb, byLegacy, byQid };
}

/** Year and platform agreement between a production row and a candidate. */
export function evidence(row, entry) {
  const a = yearOf(row.release_year), b = yearOf(entry.year);
  const yearDelta = a && b ? Math.abs(a - b) : null;
  const rowPlatforms = platformTokens(row.platforms);
  const shared = [...rowPlatforms].filter((p) => entry.platformSet?.has(p)).length;
  return {
    yearDelta,
    yearOk: yearDelta === null || yearDelta <= 1,
    shared,
    // Both sides list platforms and none is shared: another game of the same name
    // ("Metal Gear Solid" 2000 for PC is not the Game Boy Color game of that year).
    conflict: rowPlatforms.size > 0 && (entry.platformSet?.size || 0) > 0 && shared === 0,
    // Every production platform is on the CGDB entry: a port CGDB records as the same game.
    covered: rowPlatforms.size > 0 && shared === rowPlatforms.size,
  };
}
const score = (e) => (e.yearDelta === 0 ? 4 : e.yearDelta === 1 ? 3 : e.yearDelta === null ? 2 : 0) + Math.min(e.shared, 3);

/** Best candidate among those that pass the evidence rule; ties are ambiguous. */
function pick(row, candidates, { requireCovered = false } = {}) {
  const scored = candidates.map((entry) => ({ entry, ev: evidence(row, entry) }))
    // Beyond one year apart only a port CGDB records on the same entry counts (every production
    // platform listed there): "Ico" 2012 (PS3 HD) is the PS2 game's entry, "Frogger" 1997 needs review.
    .filter(({ ev }) => !ev.conflict && (requireCovered ? ev.covered : ev.yearOk || ev.covered))
    .map((c) => ({ ...c, score: score(c.ev) }))
    .sort((x, y) => y.score - x.score);
  if (!scored.length) return { none: true, rejected: candidates };
  if (scored.length > 1 && scored[0].score === scored[1].score) return { ambiguous: scored.map((c) => c.entry) };
  return scored[0];
}
const confidenceOf = (ev, strong = true) =>
  !ev.yearOk ? "low" : ev.shared > 0 || ev.yearDelta !== null ? (strong ? "high" : "medium") : "medium";
const describe = (ev) =>
  [ev.yearDelta === null ? "ano sem comparação" : ev.yearDelta === 0 ? "mesmo ano" : `ano ±${ev.yearDelta}`,
    ev.shared ? `${ev.shared} plataforma(s) em comum` : "sem plataforma em comum"].join(", ");

const result = (status, entry, method, confidence, reason, extra = {}) => ({
  status, // matched (CGDB has it) | add (known identity to collect) | legacy | review | unresolved
  cgdbId: entry?.source === "cgdb" ? entry.id : null,
  qid: entry?.qid || null,
  cgdbTitle: entry?.title || null,
  readiness: entry?.readiness || null,
  method, confidence, reason, ...extra,
});
const located = (entry, method, confidence, reason, extra) =>
  result(entry.source === "cgdb" ? "matched" : "add", entry, method, confidence, reason, extra);

/**
 * Match one production row ({ title, release_year, platforms, igdb_id }).
 * ctx: { cgdb, index } from buildIndex; identities: Map igdbId → { qid, via, ... };
 * titleIdentities: Map titleKey → { qid, via, ... }; overrides: Map igdbId|"title:<key>" → override.
 */
export function matchRow(row, ctx) {
  const igdb = row.igdb_id == null || row.igdb_id === "" ? null : String(row.igdb_id);
  const key = titleKey(row.title);
  const findQid = (qid) => ctx.cgdb.byQid.get(qid) || ctx.index.byQid.get(qid) || null;

  const override = (igdb && ctx.overrides?.get(igdb)) || ctx.overrides?.get(`title:${key}`);
  const legacy = igdb && ctx.cgdb.byLegacy.get(igdb);
  if (legacy?.length)
    return result("matched", legacy[0], override ? override.method || "editorial" : "legacy", override ? "reviewed" : "legacy",
      override?.reason || "Registro do CGDB com dados de produção para este IGDB id");
  if (override) {
    const method = override.method || "editorial";
    if (override.legacy) return result("legacy", null, method, "reviewed", override.reason, { legacyReason: override.reason });
    const target = findQid(override.qid);
    if (target) return located(target, method, "reviewed", override.reason);
    return result("add", { qid: override.qid, title: override.title }, method, "reviewed", override.reason);
  }
  if (igdb) {
    const byId = ctx.cgdb.byIgdb.get(igdb) || [];
    if (byId.length) {
      // Wikidata sometimes lists one IGDB id on an original and on its remake: title and year decide.
      const exact = byId.filter((e) => [e.title, ...(e.names || [])].some((n) => titleKey(n) === key));
      const chosen = (exact.length ? exact : byId).map((entry) => ({ entry, s: score(evidence(row, entry)) }))
        .sort((a, b) => b.s - a.s)[0].entry;
      return located(chosen, "igdb-id", "high", "IGDB id no item Wikidata da ficha (P5794/P9043)");
    }
    const identity = ctx.identities?.get(igdb);
    if (identity?.qid && identity.admissible !== false) {
      const target = findQid(identity.qid);
      if (target) return located(target, "igdb-wikidata", "high", "IGDB id encontrado no Wikidata (P9043)");
      return result("add", { qid: identity.qid, title: identity.title }, "igdb-wikidata", "high",
        "IGDB id encontrado no Wikidata (P9043); identidade fora do CGDB");
    }
  }

  const tryNames = (map, keys, method, strong) => {
    for (const { key: k, kind } of keys) {
      const candidates = (map.get(k) || []);
      if (!candidates.length) continue;
      const chosen = pick(row, candidates);
      if (chosen.ambiguous)
        return result("review", null, method, "low", `Mais de um candidato para "${row.title}"`,
          { candidates: chosen.ambiguous.map(({ id, qid, title, year }) => ({ id, qid, title, year })) });
      if (chosen.none) continue;
      const { entry, ev } = chosen;
      return located(entry, kind === "exact" ? method : `${method}:${kind}`, confidenceOf(ev, strong && kind === "exact"),
        `${kind === "exact" ? "Mesmo título" : `Título sem "${kind}"`}: ${describe(ev)}`);
    }
    return null;
  };
  const exact = [{ key, kind: "exact" }];
  const variants = titleVariants(row.title);
  const found =
    tryNames(ctx.cgdb.byName, exact, "title", true) ||
    tryNames(ctx.cgdb.byEdition, [...exact, ...variants], "edition-bundle", false) ||
    tryNames(ctx.cgdb.byName, variants, "variant", false);
  if (found) return found;

  const indexed = (ctx.index.byName.get(key) || []);
  if (indexed.length === 1)
    return result("add", indexed[0], "index-title", "medium", "Mesmo título no índice de prioridade (identidade Wikidata conhecida)");

  const wiki = ctx.titleIdentities?.get(key);
  if (wiki?.qid && wiki.admissible !== false) {
    const target = findQid(wiki.qid);
    if (target) return located(target, "wikipedia-title", "medium", "Artigo da Wikipédia com o mesmo título");
    return result("add", { qid: wiki.qid, title: wiki.title }, "wikipedia-title", "medium",
      "Artigo da Wikipédia com o mesmo título; identidade conferida no Wikidata");
  }

  for (const variant of remasterVariants(row.title)) {
    const chosen = pick(row, ctx.cgdb.byName.get(variant.key) || [], { requireCovered: true });
    if (chosen.entry)
      return located(chosen.entry, "remaster-entry", "medium",
        `Remaster sem identidade própria; a ficha original lista as plataformas de produção (${describe(chosen.ev)})`);
  }
  const near = [...(ctx.cgdb.byName.get(key) || []), ...variants.flatMap((v) => ctx.cgdb.byName.get(v.key) || [])];
  return result("unresolved", null, null, null, near.length
    ? `Título igual com ano e plataformas diferentes: ${near.map((e) => `${e.title} (${e.year ?? "?"})`).join(", ")}`
    : "Nenhum candidato", near.length ? { candidates: near.map(({ id, qid, title, year }) => ({ id, qid, title, year })) } : {});
}

/** GOTY rows without a game row: one row per IGDB id, preferring a title that is not a person's name. */
export function gotyRows(rows) {
  const byId = new Map();
  for (const row of rows) {
    const id = String(row.igdb_id || "");
    if (!id) continue;
    const list = byId.get(id) || [];
    list.push(row);
    byId.set(id, list);
  }
  return [...byId.entries()].map(([igdb, list]) => {
    // A performance nominee (a person) shares the IGDB id of the game; the game title wins.
    const titles = list.map((r) => r.title);
    const main = list.length > 1 ? list.find((r) => !/^[A-ZÀ-Ý][\p{L}'’.-]+(?: [A-ZÀ-Ý][\p{L}'’.-]+){1,2}$/u.test(r.title)) || list[0] : list[0];
    return { ...main, igdb_id: igdb, titles, kinds: [...new Set(list.map((r) => r.kind))] };
  });
}

/** Deterministic UUID (v5 layout) for a CGDB legacy record of one IGDB id. */
export function legacyId(createHash, igdbId) {
  const bytes = createHash("sha1")
    .update(Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex"))
    .update(`https://www.igdb.com/games/id/${igdbId}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Counts for the summary. */
export function summarize(entries) {
  const count = (fn) => entries.reduce((acc, e) => { const k = fn(e); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  return {
    total: entries.length,
    byStatus: count((e) => e.status),
    byMethod: count((e) => `${e.status}:${e.method || "-"}`),
    byConfidence: count((e) => e.confidence || "-"),
  };
}
