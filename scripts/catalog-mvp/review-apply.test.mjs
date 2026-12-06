import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { reviewFingerprint } from "./review.mjs";
import { applyReviewDecision, alreadyApplied, validateReviewBatch } from "./review-apply.mjs";

const makeGame = () => ({ id: "97431c5e-19e9-53c7-ac5f-a44d485530c8", title: "Hades", qid: "Q59756366",
  platforms: ["Nintendo Switch"], description: "Retain synopsis", revision: 7, release_year: 2020,
  screenshot_urls: [], trailer_url: null, image_url: "/old-cover", provenance: { cover: { url: "https://cdn.supergiantgames.com/old.webp" } } });
const source = "https://www.supergiantgames.com/games/hades/";
const candidate = { url: "https://cdn.supergiantgames.com/game.webp", source, note: "Same game and edition, official media" };
const review = (game, extra = {}) => ({ gameId: game.id, fingerprint: reviewFingerprint(game), status: "proposed",
  note: "Add identified media", visualInspected: true,
  reviewer: { kind: "llm", name: "Codex", model: "luna", effort: "high", executionId: "real-execution" },
  evidence: [{ kind: "visual", source, note: "Inspected proposed game image" }], ...extra });
const image = () => sharp({ create: { width: 400, height: 600, channels: 3, background: "#305070" } }).png().toBuffer();

test("stale decisions reject before any network or provenance mutations", async () => {
  const game = makeGame(), before = JSON.stringify(game); let calls = 0;
  await assert.rejects(applyReviewDecision(game, review(game, { fingerprint: "old" }), { get: async () => calls++ }), /stale/);
  assert.equal(calls, 0); assert.equal(JSON.stringify(game), before);
});
test("cover application requires candidate-specific visual evidence and preserves metadata", async () => {
  const game = makeGame(), bytes = await image(); let writes = 0;
  const decision = review(game, { proposals: { cover: candidate } });
  const result = await applyReviewDecision(game, decision, {
    get: async (url, max) => { assert.equal(url, candidate.url); assert.equal(max, 8_000_000); return { bytes }; },
    publishCover: async (asset, encoded) => { writes++; game.provenance.cover = asset; game.image_url = "/new-cover"; assert.equal((await sharp(encoded).metadata()).format, "webp"); },
  });
  assert.equal(writes, 1); assert.equal(result.coverChanged, true);
  assert.equal(game.description, "Retain synopsis"); assert.deepEqual(game.platforms, ["Nintendo Switch"]);
  assert.equal(game.revision, 7); assert.equal(game.release_year, 2020);
  assert.equal(game.provenance.llmRefinement.reviewer.executionId, "real-execution");
  assert.notEqual(result.inputFingerprint, result.outputFingerprint);
});
test("unrelated evidence, uninspected cover and placeholder sources never download", async () => {
  for (const extra of [
    { evidence: [{ kind: "visual", source: "https://www.nintendo.com/", note: "Different source" }] },
    { visualInspected: false },
    { proposals: { cover: { ...candidate, url: "https://example.com/cover.webp" } } },
  ]) {
    const game = makeGame(); let calls = 0;
    const result = await applyReviewDecision(game, review(game, { proposals: { cover: candidate }, ...extra }), { get: async () => calls++ });
    assert.equal(calls, 0); assert.equal(result.changed, false); assert.equal(result.issues.length, 1);
  }
});
test("gallery appends through shared validation and retains accepted order", async () => {
  const game = makeGame(); game.screenshot_urls = ["/existing-1", "/existing-2", "/existing-3", "/existing-4"];
  const bytes = await image(); let writes = 0;
  const result = await applyReviewDecision(game, review(game, { proposals: { gallery: [candidate, { ...candidate, url: "https://cdn.supergiantgames.com/other.webp" }] } }), {
    get: async () => ({ bytes }), publishScreenshot: async () => { writes++; return "/new-screenshot"; },
  });
  assert.equal(writes, 1); assert.equal(result.galleryAdded, 1);
  assert.deepEqual(game.screenshot_urls, ["/existing-1", "/existing-2", "/existing-3", "/existing-4", "/new-screenshot"]);
});
test("trailer uses current oEmbed identity without claiming playback verification", async () => {
  const game = makeGame();
  const trailer = { ...candidate, url: "https://youtu.be/abcdefghijk", title: "Hades - Launch Trailer" };
  const result = await applyReviewDecision(game, review(game, { proposals: { trailer } }), {
    get: async (url, max) => { assert.ok(url.startsWith("https://www.youtube.com/oembed?")); assert.equal(max, 200_000); return { bytes: Buffer.from(JSON.stringify({ title: trailer.title, author_name: "Supergiant Games" })) }; },
  });
  assert.equal(result.trailerChanged, true); assert.equal(game.trailer_url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(game.provenance.trailer.playbackTested, false);
});
test("unknown proposed title is resolved live but cannot admit a different game", async () => {
  for (const title of ["Hades - Launch Trailer", "Hades II - Launch Trailer"]) {
    const game = makeGame(), trailer = { ...candidate, url: "https://youtu.be/abcdefghijk", title: "" };
    const result = await applyReviewDecision(game, review(game, { proposals: { trailer } }), {
      get: async () => ({ bytes: Buffer.from(JSON.stringify({ title, author_name: "Supergiant Games" })) }),
    });
    assert.equal(result.trailerChanged, title === "Hades - Launch Trailer");
    if (result.trailerChanged) { assert.equal(game.provenance.trailer.proposedTitle, ""); assert.equal(game.provenance.trailer.actualTitle, title); }
  }
});
test("proposed generic trailer title may be confirmed by live identity; approved title stays strict", async () => {
  for (const status of ["proposed", "approved"]) {
    const game = { ...makeGame(), title: "Bloodborne" };
    const trailer = { ...candidate, url: "https://www.youtube.com/watch?v=G203e1HhixY", source: "https://thegamesdb.net/game.php?id=20960", title: "Bloodborne trailer" };
    const result = await applyReviewDecision(game, review(game, { status, evidence: [{ kind: "source", source: trailer.source, note: "Page links trailer; search cannot read exact title" }], visualInspected: false, proposals: { trailer } }), {
      get: async () => ({ bytes: Buffer.from(JSON.stringify({ title: "Bloodborne Debut Trailer", author_name: "PlayStation" })) }),
    });
    assert.equal(result.trailerChanged, status === "proposed");
    if (status === "proposed") {
      assert.equal(game.provenance.trailer.title, "Bloodborne Debut Trailer");
      assert.equal(game.provenance.trailer.proposedTitle, "Bloodborne trailer");
      assert.equal(game.provenance.trailer.actualTitle, "Bloodborne Debut Trailer");
      assert.equal(game.provenance.trailer.titleConfirmMethod, "oembed_identity_verified_from_proposal");
      assert.equal(game.provenance.trailer.note, trailer.note);
    } else assert.match(result.issues[0], /reviewed title changed/);
  }
  const game = { ...makeGame(), title: "Bloodborne" };
  const trailer = { ...candidate, url: "https://youtu.be/abcdefghijk", title: "Bloodborne trailer" };
  const result = await applyReviewDecision(game, review(game, { proposals: { trailer } }), {
    get: async () => ({ bytes: Buffer.from(JSON.stringify({ title: "Bloodborne II - Launch Trailer" })) }),
  });
  assert.equal(result.trailerChanged, false); assert.match(result.issues[0], /identity mismatch/);
});
test("wrong sequel and changed video title reject, incomplete reviews only record", async () => {
  for (const title of ["Hades II - Launch Trailer", "Hades - Soundtrack"]) {
    const game = makeGame(); const trailer = { ...candidate, url: "https://youtu.be/abcdefghijk", title };
    const result = await applyReviewDecision(game, review(game, { proposals: { trailer } }), { get: async () => ({ bytes: Buffer.from(JSON.stringify({ title })) }) });
    assert.equal(result.changed, false); assert.equal(game.trailer_url, null); assert.equal(result.issues.length, 1);
  }
  const game = makeGame(); let called = false;
  const result = await applyReviewDecision(game, review(game, { status: "incomplete", proposals: { cover: candidate } }), { get: async () => { called = true; } });
  assert.equal(called, false); assert.equal(result.changed, false); assert.equal(game.provenance.llmRefinement.status, "incomplete");
});

test("approved gallery replacement preserves history and can remove wrong screenshots", async () => {
  const game = makeGame(), bytes = await image();
  game.screenshot_urls = ["/wrong-edition", "/old2", "/old3", "/old4", "/old5"];
  game.provenance.gallery = [{ localUrl: "/wrong-edition", url: "https://cdn.supergiantgames.com/wrong.webp" }];
  const before = structuredClone(game.provenance.gallery);
  const decision = review(game, { status: "approved", proposals: { galleryMode: "replace", gallery: [candidate] } });
  const result = await applyReviewDecision(game, decision, { get: async () => ({ bytes }), publishScreenshot: async () => "/correct-edition" });
  assert.equal(result.galleryReplaced, true); assert.equal(result.changed, true);
  assert.deepEqual(game.screenshot_urls, ["/correct-edition"]);
  assert.deepEqual(game.provenance.galleryHistory[0].urls, ["/wrong-edition", "/old2", "/old3", "/old4", "/old5"]);
  assert.deepEqual(game.provenance.galleryHistory[0].assets, before);
});
test("gallery replacement is all-or-nothing for decode failures and duplicates", async () => {
  for (const badBytes of [Buffer.from("not an image"), await image()]) {
    const game = makeGame(), good = await image();
    game.screenshot_urls = ["/existing"];
    game.provenance.gallery = [{ localUrl: "/existing", url: "https://cdn.supergiantgames.com/existing.webp" }];
    const original = JSON.stringify([game.screenshot_urls, game.provenance.gallery]);
    const second = { ...candidate, url: "https://cdn.supergiantgames.com/second.webp" };
    const result = await applyReviewDecision(game, review(game, { status: "approved", proposals: { galleryMode: "replace", gallery: [candidate, second] } }), {
      get: async (url) => ({ bytes: url === candidate.url ? good : badBytes }), publishScreenshot: async () => "/new-uncommitted-asset",
    });
    assert.equal(result.changed, false); assert.equal(result.galleryReplaced, false);
    assert.equal(JSON.stringify([game.screenshot_urls, game.provenance.gallery]), original);
    assert.ok(result.issues.some((issue) => issue.includes("replacement aborted")));
    assert.equal(game.provenance.galleryHistory, undefined);
  }
});
test("identical completed review is idempotent, changed proposal and failed review remain actionable", async () => {
  const game = makeGame(), decision = review(game, { proposals: {} });
  await applyReviewDecision(game, decision, {});
  assert.equal(alreadyApplied(game, decision), true);
  const before = JSON.stringify(game);
  const report = await applyReviewDecision(game, decision, {});
  assert.equal(report.alreadyApplied, true); assert.equal(report.changed, false);
  assert.equal(JSON.stringify(game), before);
  assert.equal(alreadyApplied(game, { ...decision, proposals: { cover: candidate } }), false);
  game.provenance.llmRefinementHistory[0].issues = ["timeout"];
  assert.equal(alreadyApplied(game, decision), false);
});
test("batch preflight rejects unknown, duplicate, empty and mixed valid/stale decisions without mutation", () => {
  const game = makeGame(), decision = review(game), before = JSON.stringify(game);
  for (const payload of [
    { schema: 2, decisions: [decision] }, { schema: 1, decisions: [] },
    { schema: 1, decisions: [decision, decision] },
    { schema: 1, decisions: [{ ...decision, gameId: "unknown" }] },
    { schema: 1, decisions: [{ ...decision, fingerprint: "stale" }] },
  ]) assert.throws(() => validateReviewBatch(payload, [game]));
  assert.equal(validateReviewBatch({ schema: 1, decisions: [decision] }, [game]).length, 1);
  assert.equal(JSON.stringify(game), before);
});
