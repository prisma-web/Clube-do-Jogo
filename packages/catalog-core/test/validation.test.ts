import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCandidate, canTransition } from "../src/index.ts";
import type { CatalogCandidate } from "../../catalog-contracts/src/index.ts";
function candidate(): CatalogCandidate {
  return {
    game: {
      id: "10000000-0000-4000-8000-000000000001",
      title: "Original title",
      aliases: [],
      description: "",
      release_year: null,
      duration_hours: null,
      average_rating: null,
      genres: [],
      platforms: [],
      image_url: null,
      screenshot_urls: [],
      trailer_url: null,
      revision: 1,
    },
    evidence: [
      {
        field: "title",
        value: "Original title",
        url: "https://www.wikidata.org/wiki/Q1",
        collectedAt: "2026-09-07T00:00:00Z",
        license: "CC0",
        confidence: 0.9,
      },
    ],
    model: "test-model",
    promptVersion: "v2",
  };
}
const hosts = ["www.wikidata.org"];
const now = Date.parse("2026-09-08T00:00:00Z");
test("unknown optional data is permitted, unsupported populated data is not", () => {
  const c = candidate();
  assert.deepEqual(validateCandidate(c, hosts, now), []);
  c.game.release_year = 2020;
  assert.ok(
    validateCandidate(c, hosts, now).includes("unsupported:release_year"),
  );
});
test("aliases need evidence; remakes cannot be silently conflated", () => {
  const c = candidate();
  c.game.aliases = ["Another edition"];
  assert.ok(validateCandidate(c, hosts, now).includes("unsupported:aliases"));
});
test("unapproved hosts, credentials and future evidence fail closed", () => {
  const c = candidate();
  c.evidence[0].url = "https://www.wikidata.org.attacker.invalid/wiki/Q1";
  c.evidence[0].collectedAt = "2099-01-01";
  assert.ok(validateCandidate(c, hosts, now).includes("unapproved_source"));
  assert.ok(validateCandidate(c, hosts, now).includes("invalid_evidence_date"));
});
test("media requires a specific allowed license and secure URL", () => {
  const c = candidate();
  c.game.image_url = "http://127.0.0.1/private";
  assert.ok(validateCandidate(c, hosts, now).includes("unlicensed_media"));
  assert.ok(validateCandidate(c, hosts, now).includes("invalid_media_url"));
});
test("rich media provenance rejects IGDB and RAWG even outside public projections", () => {
  const c = candidate();
  c.game.details = {
    schemaVersion: 4,
    gameType: "main_game",
    names: [],
    releases: [],
    companies: [],
    relations: [],
    themes: [],
    gameModes: [],
    perspectives: [],
    playerModes: [],
    ageRatings: [],
    officialWebsites: [],
    stores: [],
    originalLanguages: [],
    supportedLanguages: [],
    accessibility: [],
    crossplay: [],
    crossSave: [],
    systemRequirements: [],
    durationEstimates: [],
    mediaCandidates: [
      {
        role: "cover",
        sourceUrl: "https://images.igdb.com/igdb/image/upload/cover.jpg",
        previewUrl: "https://media.rawg.io/media/example.jpg",
        sourceProvider: "IGDB",
        official: false,
        independenceBasis: "Claimed independent",
        rightsStatus: "unreviewed",
        rightsUrl: null,
        license: null,
        attribution: null,
        width: null,
        height: null,
        spoiler: false,
      },
    ],
    videoCandidates: [
      {
        provider: "other",
        externalId: "rawg-video",
        sourceUrl: "https://media.rawg.io/video.mp4",
        channelName: null,
        channelId: null,
        kind: "representative",
        official: false,
        embeddable: false,
        language: null,
        lastVerifiedAt: null,
      },
    ],
  };
  const errors = validateCandidate(c, hosts, now);
  assert.ok(errors.includes("non_independent_media_source"));
  assert.ok(errors.includes("invalid_media_preview_url"));
  assert.ok(errors.includes("invalid_video_candidate_url"));
});
test("malformed model output cannot be published", () => {
  const c = candidate();
  c.game.platforms = null as never;
  assert.ok(validateCandidate(c, hosts, now).includes("invalid_arrays"));
});
test("out of range and nonfinite values are rejected", () => {
  const c = candidate();
  c.game.average_rating = NaN;
  c.game.duration_hours = -1;
  c.game.release_year = 1500;
  const e = validateCandidate(c, hosts, now);
  assert.ok(e.includes("invalid_rating"));
  assert.ok(e.includes("invalid_duration"));
  assert.ok(e.includes("invalid_release_year"));
});
test("publication requires a review stage", () => {
  for (const state of [
    "queued",
    "researching",
    "candidate_ready",
    "retryable_failure",
  ] as const)
    assert.equal(canTransition(state, "published"), false);
});
