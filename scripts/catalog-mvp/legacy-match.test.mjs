import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  buildIndex, gotyRows, legacyId, matchRow, platformTokens, remasterVariants, titleKey, titleVariants,
} from "./legacy-match.mjs";

const game = (id, title, year, platforms = [], extra = {}) =>
  ({ source: "cgdb", id, qid: `Q${id}`, title, year, platforms, names: [], readiness: "ready", ...extra });
const context = (cgdb, { index = [], identities = [], titles = [], overrides = [] } = {}) => ({
  cgdb: buildIndex(cgdb),
  index: buildIndex(index.map((row) => ({ source: "index", year: null, platforms: [], names: [], ...row }))),
  identities: new Map(identities),
  titleIdentities: new Map(titles),
  overrides: new Map(overrides),
});

test("titleKey: accents, apostrophes, roman numerals, '&' and disambiguation", () => {
  assert.equal(titleKey("Baldur's Gate III"), titleKey("Baldur’s Gate 3"));
  assert.equal(titleKey("Alan Wake II"), "alan wake 2");
  assert.equal(titleKey("Ōkami"), "okami");
  assert.equal(titleKey("Dead Space (2008 video game)"), "dead space");
  assert.equal(titleKey("God of War (2018)"), "god of war");
  assert.equal(titleKey("Ratchet & Clank"), "ratchet and clank");
  // Single letters stay letters: "Pokémon X" is not "Pokémon 10".
  assert.equal(titleKey("Pokémon X"), "pokemon x");
});

test("variants strip Version, edition suffixes and publisher prefixes, never remasters", () => {
  const keys = (title) => titleVariants(title).map((v) => [v.key, v.kind]);
  assert.deepEqual(keys("Pokémon Platinum Version"), [["pokemon platinum", "version"]]);
  assert.deepEqual(keys("Ori and the Blind Forest: Definitive Edition"), [["ori and the blind forest", "edition"]]);
  assert.deepEqual(keys("The Elder Scrolls V: Skyrim - Special Edition"), [["the elder scrolls v skyrim", "edition"]]);
  assert.deepEqual(keys("Marvel's Spider-Man"), [["spider man", "prefix"]]);
  assert.deepEqual(keys("Pokémon Scarlet and Pokémon Violet"), [["pokemon scarlet and violet", "pair"]]);
  assert.deepEqual(keys("Dark Souls: Remastered"), []);
  assert.deepEqual(remasterVariants("Dark Souls: Remastered"), [{ key: "dark souls", kind: "remaster" }]);
  assert.deepEqual(remasterVariants("Ōkami HD"), [{ key: "okami", kind: "remaster" }]);
});

test("platform names from IGDB and Wikidata compare equal", () => {
  assert.deepEqual([...platformTokens(["PC (Microsoft Windows)", "Xbox Series X|S", "Mac"])], ["windows", "xbox series", "mac"]);
  assert.deepEqual([...platformTokens(["Microsoft Windows", "Xbox Series X e Series S", "macOS"])], ["windows", "xbox series", "mac"]);
});

test("the IGDB id on the CGDB game's Wikidata item wins over titles", () => {
  const ctx = context([game(1, "Spider-Man", 2018, ["PlayStation 4"], { igdb: ["19565"] }), game(2, "Marvel's Spider-Man", 2018)]);
  const r = matchRow({ title: "Marvel's Spider-Man", release_year: 2018, igdb_id: 19565 }, ctx);
  assert.equal(r.status, "matched");
  assert.equal(r.cgdbId, 1);
  assert.equal(r.method, "igdb-id");
  assert.equal(r.confidence, "high");
});

test("same title needs the year within one year or a port listed on the same entry", () => {
  const ctx = context([
    game(1, "ICO", 2001, ["PlayStation 2", "PlayStation 3"]),
    game(2, "Frogger", 1981, ["Atari 2600", "Game Boy"]),
    game(3, "Tekken 2", 1995, ["arcade", "PlayStation"]),
  ]);
  const ico = matchRow({ title: "Ico", release_year: 2012, platforms: ["PlayStation 3"] }, ctx);
  assert.equal(ico.cgdbId, 1);
  assert.equal(ico.confidence, "low", "a port years later is matched but flagged");
  const tekken = matchRow({ title: "Tekken 2", release_year: 1996, platforms: ["PlayStation"] }, ctx);
  assert.deepEqual([tekken.cgdbId, tekken.confidence], [3, "high"]);
  const frogger = matchRow({ title: "Frogger", release_year: 1997, platforms: ["PC (Microsoft Windows)", "PlayStation"] }, ctx);
  assert.equal(frogger.status, "unresolved", "the 1997 remake is not the 1981 game");
  assert.equal(frogger.candidates[0].title, "Frogger");
});

test("same title and year on disjoint platforms is another game", () => {
  const ctx = context([
    game(1, "Metal Gear Solid", 1998, ["PlayStation", "Microsoft Windows"]),
    game(2, "Metal Gear Solid", 2000, ["Game Boy Color"]),
  ]);
  const r = matchRow({ title: "Metal Gear Solid", release_year: 2000, platforms: ["PC (Microsoft Windows)"] }, ctx);
  assert.equal(r.cgdbId, 1);
});

test("two equally good candidates go to review instead of being guessed", () => {
  const ctx = context([game(1, "Doom", 1993), game(2, "Doom", 1993)]);
  const r = matchRow({ title: "Doom", release_year: 1993 }, ctx);
  assert.equal(r.status, "review");
  assert.equal(r.candidates.length, 2);
});

test("editions: suffixes and CGDB edition bundles", () => {
  const ctx = context([
    game(1, "Ori and the Blind Forest", 2015, ["Xbox One", "Microsoft Windows"]),
    game(2, "Pokémon X and Y", 2013, ["Nintendo 3DS"], { editions: ["Pokémon X", "Pokémon Y"] }),
    game(3, "Pokémon Platinum", 2008, ["Nintendo DS"]),
  ]);
  const ori = matchRow({ title: "Ori and the Blind Forest: Definitive Edition", release_year: 2016, platforms: ["Xbox One"] }, ctx);
  assert.deepEqual([ori.cgdbId, ori.method], [1, "variant:edition"]);
  const x = matchRow({ title: "Pokémon X", release_year: 2013, platforms: ["Nintendo 3DS"] }, ctx);
  assert.deepEqual([x.cgdbId, x.method], [2, "edition-bundle"]);
  const platinum = matchRow({ title: "Pokémon Platinum Version", release_year: 2008 }, ctx);
  assert.deepEqual([platinum.cgdbId, platinum.method], [3, "variant:version"]);
});

test("a remaster maps to its own identity when one exists, else to an original listing its platforms", () => {
  const original = game(1, "Dark Souls", 2011, ["PlayStation 3", "Xbox 360", "Microsoft Windows", "PlayStation 4", "Xbox One", "Nintendo Switch"]);
  const row = { title: "Dark Souls: Remastered", release_year: 2018, igdb_id: 81085, platforms: ["PlayStation 4", "Xbox One", "Nintendo Switch"] };
  const own = matchRow(row, context([original], { identities: [["81085", { qid: "Q55728812" }]] }));
  assert.deepEqual([own.status, own.qid, own.method], ["add", "Q55728812", "igdb-wikidata"]);
  const fallback = matchRow(row, context([original]));
  assert.deepEqual([fallback.status, fallback.cgdbId, fallback.method], ["matched", 1, "remaster-entry"]);
  const notCovered = matchRow({ ...row, platforms: ["PlayStation 5"] }, context([original]));
  assert.equal(notCovered.status, "unresolved");
});

test("known identities outside CGDB become additions; Wikipedia titles come after", () => {
  const ctx = context([], {
    index: [{ id: "i1", qid: "Q116149653", title: "Animal Well" }],
    titles: [["little nightmares vr altered echoes", { qid: "Q138766824" }]],
  });
  const index = matchRow({ title: "Animal Well", release_year: 2024 }, ctx);
  assert.deepEqual([index.status, index.qid, index.method], ["add", "Q116149653", "index-title"]);
  const wiki = matchRow({ title: "Little Nightmares VR: Altered Echoes" }, ctx);
  assert.deepEqual([wiki.status, wiki.qid, wiki.method], ["add", "Q138766824", "wikipedia-title"]);
  const rejected = matchRow({ title: "Some Remaster" }, context([], { titles: [["some remaster", { qid: "Q1", admissible: false }]] }));
  assert.equal(rejected.status, "unresolved");
});

test("overrides: editorial mapping, collection target and legacy record", () => {
  const ctx = context([game(1, "Injustice: Gods Among Us", 2013), game(9, "Neopets", 1999, [], { legacyIgdb: ["555"] })], { overrides: [
    ["422929", { qid: "Q1", reason: "Skin (DLC)" }],
    ["376768", { qid: "Q131436199", reason: "Episódio" }],
    ["374635", { legacy: true, reason: "Sem identidade" }],
  ] });
  const skin = matchRow({ title: "Injustice: Gods Among Us - Compat Pack 2: Luchador Bane Skin", igdb_id: 422929 }, ctx);
  assert.deepEqual([skin.status, skin.cgdbId, skin.method, skin.confidence], ["matched", 1, "editorial", "reviewed"]);
  const episode = matchRow({ title: "Dispatch: Episode 1 - Pivot", igdb_id: 376768 }, ctx);
  assert.deepEqual([episode.status, episode.qid], ["add", "Q131436199"]);
  assert.equal(matchRow({ title: "Rolla", igdb_id: 374635 }, ctx).status, "legacy");
  const legacy = matchRow({ title: "Anything", igdb_id: "555" }, ctx);
  assert.deepEqual([legacy.cgdbId, legacy.method], [9, "legacy"]);
  const created = context([game(7, "Rolla", 2026, [], { qid: null, legacyIgdb: ["374635"] })], { overrides: [
    ["374635", { legacy: true, reason: "Sem identidade" }],
  ] });
  const rolla = matchRow({ title: "Rolla", igdb_id: 374635 }, created);
  assert.deepEqual([rolla.status, rolla.cgdbId, rolla.method], ["matched", 7, "editorial"]);
});

test("GOTY rows: one per IGDB id, the game title over a performer's name", () => {
  const rows = gotyRows([
    { igdb_id: "141114", title: "Patrick Gibson", kind: "goty_nominee" },
    { igdb_id: "141114", title: "007 First Light", kind: "goty_nominee" },
    { igdb_id: "126459", title: "Valorant", kind: "goty_nominee" },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.igdb_id === "141114").title, "007 First Light");
  assert.deepEqual(rows.find((r) => r.igdb_id === "141114").titles, ["Patrick Gibson", "007 First Light"]);
});

test("legacy ids are stable UUIDs per IGDB id", () => {
  const a = legacyId(createHash, "374635");
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(a, legacyId(createHash, 374635));
  assert.notEqual(a, legacyId(createHash, "374636"));
});

test("legacy covers come only from the IGDB image CDN", async () => {
  const { legacyCoverUrl } = await import("./legacy-reconcile.mjs");
  assert.equal(legacyCoverUrl("https://images.igdb.com/igdb/image/upload/t_cover_big/co1lat.jpg").hostname, "images.igdb.com");
  for (const url of ["http://images.igdb.com/igdb/image/upload/t_cover_big/co1lat.jpg",
    "https://www.igdb.com/games/rolla", "https://images.igdb.com/../etc/passwd",
    "https://images.igdb.com.evil.test/igdb/image/upload/t_cover_big/co1lat.jpg"])
    assert.throws(() => legacyCoverUrl(url), /legacy_cover_url_refused/, url);
});
