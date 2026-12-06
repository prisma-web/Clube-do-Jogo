import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRow,
  contactSheetParts,
  contactSheetUrl,
  decisionState,
  filterHref,
  filterRows,
  gameGaps,
  parseFilters,
  portableSource,
  reviewFingerprint,
  synopsisLanguage,
} from "./studio-model.ts";

const id = "e82ac392-ab4a-5a3a-b94c-7993f95a1e34";
const run = "1791152699061-7db2c0c4-10d8-4d21-bd9f-f70eba2159b3";
const game = (patch = {}) => ({
  id,
  qid: "Q151614",
  title: "Sonic Colors",
  description:
    "Sonic Colors is a 2010 platform game developed by Sonic Team and published by Sega for the Wii.",
  platforms: ["Wii"],
  genres: ["plataforma"],
  release_year: null,
  image_url: `/api/local-catalog/${id}/cover`,
  screenshot_urls: [],
  trailer_url: null,
  readiness: "ready",
  issues: [],
  provenance: { cover: { width: 460, height: 215 } },
  ...patch,
});

test("synopsis language heuristic separates Portuguese, English and empty text", () => {
  assert.equal(synopsisLanguage("Um jogo de plataforma em que você explora o mundo com seus amigos."), "pt");
  assert.equal(synopsisLanguage(game().description), "en");
  assert.equal(synopsisLanguage("   "), "none");
});

test("gaps mirror the review audit plus language and year", () => {
  const gaps = gameGaps(game());
  for (const gap of ["nonportrait_cover", "gallery_below_five", "missing_trailer", "synopsis_not_ptbr", "missing_year"])
    assert.ok(gaps.includes(gap), gap);
  assert.ok(!gaps.includes("missing_cover"));
});

test("legacy absolute evidence paths display relative and map to the sheet route", () => {
  const legacy = `/home/ppm/Projects/Prismasoft/Clube-do-Jogo/Code/.local/catalog-mvp/review/runs/${run}/contact-sheets/covers-001.webp`;
  assert.equal(portableSource(legacy), `review/runs/${run}/contact-sheets/covers-001.webp`);
  assert.equal(contactSheetUrl(legacy), `/api/local-catalog/review-sheet/${run}/covers-001.webp`);
  assert.equal(contactSheetUrl(`review/runs/${run}/contact-sheets/covers-002.webp`), `/api/local-catalog/review-sheet/${run}/covers-002.webp`);
  assert.equal(contactSheetUrl("https://example.com/a.webp"), null);
  assert.equal(contactSheetParts(run, "covers-001.webp"), true);
  assert.equal(contactSheetParts("../../etc", "covers-001.webp"), false);
  assert.equal(contactSheetParts(run, "../catalog.json"), false);
});

test("decision state reports stale and applied like review.mjs audit", () => {
  const current = game();
  const fingerprint = reviewFingerprint(current);
  const fresh = decisionState(current, [{ gameId: id, status: "approved", fingerprint }]);
  assert.deepEqual([fresh.status, fresh.stale, fresh.applied], ["approved", false, false]);
  const old = decisionState(current, [{ gameId: id, status: "proposed", fingerprint: "before" }]);
  assert.equal(old.stale, true);
  const applied = game({
    provenance: { cover: { width: 460, height: 215 }, llmRefinement: { inputFingerprint: "before", outputFingerprint: fingerprint, applied: true } },
  });
  const state = decisionState(applied, [{ gameId: id, status: "proposed", fingerprint: "before" }]);
  assert.deepEqual([state.applied, state.stale], [true, false]);
  assert.equal(decisionState(current, undefined), null);
});

test("filters are whitelisted and combine", () => {
  const filters = parseFilters({ q: "sonic", llm: "evil", gap: "missing_trailer", page: "-3" });
  assert.deepEqual(filters, { q: "sonic", readiness: "", llm: "", gap: "missing_trailer", media: "", cover: "", trailer: "", bundle: "", compression: "", page: 1 });
  const rows = [buildRow(game(), 0, "ready", undefined), buildRow(game({ id: "00000000-0000-0000-0000-000000000000", title: "Hades", trailer_url: "https://www.youtube.com/watch?v=abcdefghijk" }), 1, "ready", undefined)];
  assert.deepEqual(filterRows(rows, filters).map((row) => row.title), ["Sonic Colors"]);
  assert.deepEqual(filterRows(rows, { ...filters, q: "", gap: "", llm: "none" }).length, 2);
  assert.equal(filterHref({ q: "a b", page: 1, llm: "" }), "/mvp/games?q=a+b");
});
