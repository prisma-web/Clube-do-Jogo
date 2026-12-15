import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releaseDate } from "../../packages/domain/src/release-date.ts";
import { releaseRows } from "../catalog-pilot/model.mjs";
import {
  ANNOUNCEMENT_LANE,
  applySignals,
  lastQidCreatedBefore,
  needsCreatedDate,
  notableNewItem,
  planAdmissions,
  refreshScope,
} from "./announcements-lib.mjs";
import {
  ANNOUNCED_UNDATED_MAX_YEARS,
  releaseYear,
  announcementFor,
  createdFallbackApplies,
  firstPlayableDate,
  metadataPatch,
  nextReleaseYear,
  projectionFingerprint,
  releasePending,
  RELEASE_MOVE_MAX_YEARS,
} from "./policy.mjs";

const time = (date, precision = 11, rank = "normal") => ({
  rank,
  mainsnak: { snaktype: "value", datavalue: { value: { time: `+${date}T00:00:00Z`, precision } } },
});
const unknown = { rank: "normal", mainsnak: { snaktype: "somevalue" } };
const item = (id) => ({ mainsnak: { snaktype: "value", datavalue: { value: { id } } }, rank: "normal" });
const entity = ({ id = "Q1", released = [], announced = [], sitelinks = 0, platforms = ["Q5014725"], developers = [], label = "Game" } = {}) => ({
  id,
  labels: { en: { value: label } },
  sitelinks: Object.fromEntries(Array.from({ length: sitelinks }, (_, n) => [`wiki${n}`, {}])),
  claims: { P31: [item("Q7889")], P400: platforms.map(item), P577: released, P6949: announced, P178: developers.map(item) },
});
const rows = (claims) => claims.filter((c) => c.mainsnak.datavalue).map((c) => ({
  date: c.mainsnak.datavalue.value.time, precision: c.mainsnak.datavalue.value.precision, rank: c.rank, event: "Lançamento — tipo não informado",
}));
const today = "2026-12-15";
const cached = JSON.parse(readFileSync(new URL("../../tests/fixtures/catalog-mvp/wikidata-release-entities.json", import.meta.url), "utf8"));
const real = (title) => {
  const found = Object.values(cached.entities).find((candidate) => candidate.labels.en.value === title);
  assert.ok(found, title);
  return { entity: found, releases: releaseRows(found, (id) => cached.labels[id] || id), created: cached.created[found.id] ?? null };
};
const early = (date, precision = 11) => ({ date: `+${date}T00:00:00Z`, precision, rank: "normal", event: "Acesso antecipado" });

test("Wikidata moves a recent release year, never a settled one, and never by more than the guard", () => {
  assert.deepEqual(nextReleaseYear(2026, { year: 2027, basis: "earliest-publication" }, { today }), { year: 2027, basis: "earliest-publication", moved: true });
  assert.deepEqual(nextReleaseYear(2027, { year: 2026, basis: "earliest-publication" }, { today }), { year: 2026, basis: "earliest-publication", moved: true });
  assert.deepEqual(nextReleaseYear(1998, { year: 1999, basis: "earliest-publication" }, { today }), { year: 1998, moved: false }, "an old game keeps the reviewed year");
  assert.deepEqual(nextReleaseYear(2026, { year: 2026 + RELEASE_MOVE_MAX_YEARS + 1, basis: "earliest-publication" }, { today }).rejected,
    { year: 2032, reason: `mudança de mais de ${RELEASE_MOVE_MAX_YEARS} anos` });
  assert.deepEqual(nextReleaseYear(null, { year: 2027, basis: "earliest-publication" }, { today }), { year: 2027, basis: "earliest-publication", moved: true });
});

test("a year is never cleared automatically: a lost date is recorded for review", () => {
  const review = { year: null, reason: "Wikidata deixou de informar a data de lançamento" };
  assert.deepEqual(nextReleaseYear(2026, null, { pending: true, today }), { year: 2026, moved: false, rejected: review });
  assert.deepEqual(nextReleaseYear(2019, null, { pending: true, today }), { year: 2019, moved: false, rejected: review });
  assert.deepEqual(nextReleaseYear(2026, null, { today }), { year: 2026, moved: false }, "a missing date alone keeps the year");
  assert.deepEqual(nextReleaseYear(null, null, { pending: true, today }), { year: null, moved: false });
  const game = { release_year: 2026, releases: rows([time("2026-11-11")]), provenance: { metadataCheckedAt: "2026-11-01T00:00:00Z" } };
  const unknownNow = metadataPatch(game, entity({ released: [unknown], announced: [time("2026-06-07")] }), () => "", "2026-12-15T00:00:00Z");
  assert.equal(unknownNow.release_year, undefined);
  assert.deepEqual(unknownNow.provenance.releaseMoveRejected, { ...review, at: "2026-12-15T00:00:00Z" });
  const earlyOnly = metadataPatch(game, entity({ announced: [time("2026-06-07")] }), () => "", "2026-12-15T00:00:00Z");
  assert.equal(earlyOnly.release_year, undefined, "P6949 without a date keeps the year");
});

test("a game is awaiting release when it has no usable date and Wikidata says it is coming", () => {
  assert.equal(releasePending(entity({ released: [unknown] }), [], today), true, "P577 unknown value, no announcement");
  assert.equal(releasePending(entity({ announced: [time("2026-12-10")] }), [], today), true);
  assert.equal(releasePending(entity(), [], today), false, "no date and no sign of an announcement");
  const dated = entity({ released: [time("2027-03-18")], announced: [time("2026-12-10")] });
  assert.equal(releasePending(dated, rows(dated.claims.P577), today), false);
});

test("an announcement older than the bound, or a playable early access, is not awaiting release", () => {
  assert.equal(ANNOUNCED_UNDATED_MAX_YEARS, 3);
  assert.equal(releasePending(entity({ announced: [time("2023-12-16")] }), [], today), true, "just inside three years");
  assert.equal(releasePending(entity({ announced: [time("2023-12-14")] }), [], today), false);
  assert.equal(releasePending(entity({ announced: [time("2023-12-14")], released: [unknown] }), [], today), false,
    "an unknown P577 says nothing about how old the announcement is");
  assert.equal(releasePending(entity({ announced: [time("2026-12-20")] }), [], today), false, "a future announcement is bad data");
  assert.equal(releasePending(entity({ announced: [time("2026-06-01")] }), [early("2025-03-01")], today), false, "playable in early access");
  assert.equal(releasePending(entity({ announced: [time("2026-06-01")] }), [early("2027-03-01")], today), true, "early access not open yet");
  assert.equal(firstPlayableDate([early("2025-03-01"), ...rows([time("2026-05-01")])]), "2025-03-01");
});

test("cached Wikidata entities: released and early-access games are not awaiting, recent announcements are", () => {
  for (const title of ["Iron Man VR", "Six Days in Fallujah", "Witchfire", "Slay the Spire 2", "Windblown", "Heroes of Might and Magic: Olden Era"]) {
    const { entity: found, releases } = real(title);
    assert.equal(releasePending(found, releases, today), false, title);
  }
  for (const title of ["Persona 6", "Besiege Together", "Titanic: Honor and Glory"]) {
    const { entity: found, releases } = real(title);
    assert.equal(releasePending(found, releases, today), true, title);
  }
});

test("cached Wikidata entities: a preferred rank never hides an earlier release", () => {
  const expected = {
    "Counter-Strike": [1999, "1999-06-19"],
    "The Legend of Zelda: Link's Awakening": [1993, "1993-06-06"],
    "A Short Hike": [2019, "2019-04-05"],
    "Age of Mythology: Retold": [2024, "2024-08-28"],
    "WCW Wrestling": [1989, "1989-12-09"],
  };
  for (const [title, [year, date]] of Object.entries(expected)) {
    const { releases } = real(title);
    assert.ok(releases.some((release) => release.rank === "preferred"), `${title} has a preferred claim`);
    assert.equal(releaseYear(releases)?.year, year, title);
    assert.equal(releaseDate(releases, year), date, title);
  }
  const port = [...rows([time("2025-05-02")]), ...rows([time("2027-02-01", 11, "preferred")])];
  assert.equal(releaseYear(port).year, 2025, "a preferred later port does not move a released game into the future");
  assert.equal(releaseDate(port, 2025), "2025-05-02");
});

test("the announcement comes from P6949 first, else from the item's creation before the game came out", () => {
  const released = rows([time("2026-11-11")]);
  assert.deepEqual(announcementFor(entity({ announced: [time("2026-12-10"), time("2026-06-07", 11, "preferred")] }), released, "2026-11-28"),
    { at: "2026-06-07", source: "wikidata-p6949" });
  assert.deepEqual(announcementFor(entity({ announced: [time("2026-12-10")] }), released), { at: "2026-12-10", source: "wikidata-p6949" },
    "a reveal-and-release keeps its P6949 announcement");
  assert.equal(announcementFor(entity(), released, "2026-11-28"), null, "an item created after the release is not an announcement");
  assert.equal(announcementFor(entity(), released, "2026-11-11T08:00:00Z"), null, "created on the release day is not before it");
  assert.deepEqual(announcementFor(entity(), released, "2026-11-10T08:00:00Z"), { at: "2026-11-10", source: "wikidata-created" }, "a shadow-drop the day after creation counts");
  assert.deepEqual(announcementFor(entity(), [], "2026-12-13T12:25:35Z"), { at: "2026-12-13", source: "wikidata-created" });
  assert.deepEqual(announcementFor(entity(), rows([time("2027-00-00", 9)]), "2026-12-13"), { at: "2026-12-13", source: "wikidata-created" });
  assert.equal(createdFallbackApplies("not a date", []), false);
  assert.equal(createdFallbackApplies("2026-12-31", rows([time("2026-00-00", 9)])), false, "created inside a year-only release that may be out");
  assert.equal(createdFallbackApplies("2026-11-05", rows([time("2026-11-00", 10)])), false, "created inside a month-only release");
  assert.equal(createdFallbackApplies("2026-10-31", rows([time("2026-11-00", 10)])), true, "created before the month began");
  assert.equal(createdFallbackApplies("2026-06-01", [early("2026-03-01"), ...rows([time("2026-11-20")])]), false, "early access already out");
  const cuboy = real("Cuboy Adventure");
  assert.deepEqual(announcementFor(cuboy.entity, cuboy.releases, cuboy.created), { at: "2026-09-16", source: "wikidata-created" },
    "created a month before a day-precise release");
});

test("a refresh records each move of the release, and the first check records none", () => {
  const moved = entity({ released: [time("2027-03-18")] });
  const game = { release_year: 2026, releases: rows([time("2026-00-00", 9)]), provenance: { metadataCheckedAt: "2026-11-01T00:00:00Z" } };
  const patch = metadataPatch(game, moved, () => "", "2026-12-15T00:00:00Z");
  assert.equal(patch.release_year, 2027);
  assert.deepEqual(patch.provenance.releaseMoves, [{ from: { year: 2026, date: "2026" }, to: { year: 2027, date: "2027-03-18" }, basis: "earliest-publication", at: "2026-12-15T00:00:00Z" }]);
  assert.equal(patch.releasePending, false);
  assert.equal(metadataPatch({ ...game, provenance: {} }, moved, () => "", "2026-12-15T00:00:00Z").provenance.releaseMoves, undefined);
  const delayed = metadataPatch({ ...game, release_year: 2027, releases: rows([time("2027-02-16")]) }, entity({ released: [time("2027-05-20")] }), () => "", "2026-12-15T00:00:00Z");
  assert.equal(delayed.release_year, undefined, "same year: the year field is untouched");
  assert.deepEqual(delayed.provenance.releaseMoves.at(-1), { from: { year: 2027, date: "2027-02-16" }, to: { year: 2027, date: "2027-05-20" }, basis: "earliest-publication", at: "2026-12-15T00:00:00Z" });
});

test("the metadata patch carries the announcement and popularity", () => {
  const patch = metadataPatch({ release_year: null, provenance: {} }, entity({ announced: [time("2026-12-10")], sitelinks: 13, released: [unknown] }), () => "", "2026-12-15T00:00:00Z");
  assert.deepEqual(patch.announcement, { at: "2026-12-10", source: "wikidata-p6949", checkedAt: "2026-12-15T00:00:00Z" });
  assert.equal(patch.popularity, 13);
  assert.equal(patch.releasePending, true);
});

test("signals bump the revision only when the projection changes", () => {
  const game = { title: "Game", revision: 3, releases: [], provenance: {} };
  const announced = entity({ announced: [time("2026-12-10")], sitelinks: 4 });
  assert.deepEqual(applySignals(game, announced), { projected: true, popularity: true });
  assert.equal(game.revision, 4);
  const fingerprint = projectionFingerprint(game);
  assert.deepEqual(applySignals(game, announced), { projected: false, popularity: false });
  assert.equal(game.revision, 4);
  assert.equal(projectionFingerprint(game), fingerprint);
});

test("the refresh scope covers unsettled releases and recent announcements only", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  assert.equal(refreshScope({ qid: "Q1", readiness: "ready", release_year: 2026 }, now), true);
  assert.equal(refreshScope({ qid: "Q1", readiness: "ready", release_year: null }, now), true);
  assert.equal(refreshScope({ qid: "Q1", readiness: "ready", release_year: 2010 }, now), false);
  assert.equal(refreshScope({ qid: "Q1", readiness: "ready", release_year: 2010, announcement: { at: "2026-06-01" } }, now), true);
  assert.equal(refreshScope({ qid: "Q1", readiness: "legacy", release_year: 2026 }, now), false);
  assert.equal(refreshScope({ readiness: "ready", release_year: 2026 }, now), false);
});

test("creation dates are fetched only for recent games without P6949", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  assert.equal(needsCreatedDate({ qid: "Q1", releases: rows([time("2025-03-01")]) }, entity(), now), true);
  assert.equal(needsCreatedDate({ qid: "Q1", releases: [] }, entity(), now), true);
  assert.equal(needsCreatedDate({ qid: "Q1", releases: rows([time("2023-03-01")]) }, entity(), now), false);
  assert.equal(needsCreatedDate({ qid: "Q1", releases: [] }, entity({ announced: [time("2026-12-10")] }), now), false);
});

test("the new-items lane starts after the last item created before the window", () => {
  assert.equal(lastQidCreatedBefore([
    { qid: "Q100", created: "2026-10-01T00:00:00Z" }, { qid: "Q250", created: "2026-10-15T00:00:00Z" },
    { qid: "Q300", created: "2026-10-16T00:00:00Z" }, { qid: "bad", created: "2026-01-01" }, { qid: "Q90", created: null },
  ], "2026-10-16"), 250);
  assert.equal(lastQidCreatedBefore([], "2026-10-16"), 0);
});

test("a new item needs some sign that people care before it is admitted", () => {
  const studio = { "Q9": { sitelinks: { a: {}, b: {}, c: {} } }, "Q8": { sitelinks: { a: {} } } };
  assert.equal(notableNewItem({ via: "wikidata-p6949" }, entity()), true);
  assert.equal(notableNewItem({ via: "wikidata-created" }, entity({ sitelinks: 1 })), true);
  assert.equal(notableNewItem({ via: "wikidata-created" }, entity({ developers: ["Q9"] }), studio), true);
  assert.equal(notableNewItem({ via: "wikidata-created" }, entity({ developers: ["Q8"] }), studio), false);
  assert.equal(notableNewItem({ via: "wikidata-created" }, entity()), false);
});

test("discovery admits notable unreleased games in the announcement lane and explains every skip", () => {
  const entities = {
    Q10: entity({ id: "Q10", label: "Revealed", announced: [time("2026-12-10")], sitelinks: 5, released: [unknown] }),
    Q11: entity({ id: "Q11", label: "Late entry", released: [time("2026-11-11")], sitelinks: 2 }),
    Q12: entity({ id: "Q12", label: "Not a game", platforms: [] }),
    Q13: entity({ id: "Q13", label: "Bot import", released: [time("2027-00-00", 9)] }),
    Q14: entity({ id: "Q14", label: "Coming", released: [time("2027-00-00", 9)], sitelinks: 1 }),
    Q15: { ...entity({ id: "Q99" }) },
  };
  const index = { games: [{ qid: "Q1" }] };
  const { rows: admitted, skipped } = planAdmissions({
    candidates: [
      { qid: "Q1", date: "2026-12-01", via: "wikidata-p6949" },
      { qid: "Q10", date: "2026-12-10", via: "wikidata-p6949" },
      { qid: "Q11", date: "2026-11-28", via: "wikidata-created" },
      { qid: "Q12", date: "2026-12-01", via: "wikidata-created" },
      { qid: "Q13", date: "2026-12-01", via: "wikidata-created" },
      { qid: "Q14", date: "2026-12-02", via: "wikidata-created" },
      { qid: "Q15", date: "2026-12-02", via: "wikidata-created" },
      { qid: "Q16", date: "2026-12-02", via: "wikidata-created" },
    ],
    entities, index, games: [], now: new Date("2026-12-15T00:00:00Z"),
  });
  assert.deepEqual(admitted.map((row) => [row.qid, row.title, row.lane, row.rank, row.priority]), [
    ["Q10", "Revealed", ANNOUNCEMENT_LANE, 2, 0], ["Q14", "Coming", ANNOUNCEMENT_LANE, 3, 0],
  ]);
  assert.deepEqual(admitted[0].signals, { sitelinks: 5, announcedAt: "2026-12-10", announcedVia: "wikidata-p6949" });
  assert.deepEqual(skipped.map((row) => [row.qid, row.reason]), [
    ["Q11", "já lançado quando entrou no Wikidata"],
    ["Q12", "sem plataforma ou não é um jogo"],
    ["Q13", "item novo sem sitelink nem estúdio com página"],
    ["Q15", "redireciona para Q99"],
    ["Q16", "sem item no Wikidata"],
  ]);
});
