import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { auditGame, reviewFingerprint, validateDecision, main, contactSheets, selectReviewGames, pendingReviewGames, hasVisualReview } from "./review.mjs";
import { codexArgs, normalizeResult, observeToolEvent } from "./review-llm.mjs";
import { reserveBatch, idleWorkerDisposition } from "./review-batch.mjs";

const game = () => ({ id: "97431c5e-19e9-53c7-ac5f-a44d485530c8", qid: "Q59756366", title: "Hades", revision: 1,
  description: "Game description", platforms: ["Windows"], image_url: "/cover", screenshot_urls: [], trailer_url: null,
  provenance: { cover: { width: 600, height: 900, source: "https://example.com/game" } }, readiness: "ready" });
const decision = (g, extra = {}) => ({ gameId: g.id, fingerprint: reviewFingerprint(g), status: "incomplete",
  note: "Gallery is not complete", visualInspected: false, reviewer: { kind: "human", name: "Reviewer" },
  evidence: [{ kind: "source", source: "https://example.com/game", note: "No gallery found on this page" }], ...extra });

test("audit separates first-pass gaps, residual LLM candidates and playback-only checks", () => {
  const g = game();
  assert.deepEqual(auditGame(g).reasons, ["gallery_below_five", "missing_trailer"]);
  assert.equal(auditGame(g).suggestedStage, "Refino automático");
  g.provenance.mediaRefinement = { version: 2 };
  assert.equal(auditGame(g).suggestedStage, "Refino LLM");
  g.screenshot_urls = ["1", "2", "3", "4", "5"];
  g.trailer_url = "https://www.youtube.com/watch?v=12345678901";
  g.provenance.trailer = { title: "Hades - Launch Trailer", source: "https://example.com/game", playbackTested: false };
  assert.deepEqual(auditGame(g).reasons, ["trailer_playback_unverified"]);
  assert.equal(auditGame(g).suggestedStage, "Verificação técnica");
});
test("media changes invalidate prior reviews; incidental counters do not", () => {
  const g = game(), fp = reviewFingerprint(g);
  g.revision++; g.provenance.mediaRefinement = { version: 9 }; g.issues = ["timeout"];
  assert.equal(reviewFingerprint(g), fp);
  g.screenshot_urls.push("new");
  assert.notEqual(reviewFingerprint(g), fp);
});
test("decisions require real execution metadata, visual evidence and current identity", () => {
  const g = game();
  assert.throws(() => validateDecision(decision(g, { fingerprint: "stale" }), g), /stale/);
  assert.throws(() => validateDecision(decision(g, { reviewer: { kind: "llm", name: "agent" } }), g), /execution_metadata/);
  assert.throws(() => validateDecision(decision(g, { visualInspected: true }), g), /visual_evidence/);
  assert.equal(validateDecision(decision(g), g).llmExecuted, false);
  const reviewed = validateDecision(decision(g, { reviewer: { kind: "llm", name: "Codex", model: "luna", effort: "high", executionId: "real-run-id" } }), g);
  assert.equal(reviewed.llmExecuted, true);
  assert.equal(reviewed.applied, false);
});
test("proposals cannot smuggle arbitrary game changes or unsafe asset URLs", () => {
  const g = game();
  const candidate = { url: "https://example.com/image.webp", source: "https://example.com/game", note: "Official screenshot" };
  assert.throws(() => validateDecision(decision(g, { proposals: { title: "Other" } }), g), /unsupported/);
  assert.throws(() => validateDecision(decision(g, { proposals: { cover: { ...candidate, url: "http://127.0.0.1/secret" } } }), g), /invalid_cover/);
  assert.throws(() => validateDecision(decision(g, { proposals: { cover: { ...candidate, url: "https://images.igdb.com/image.png" } } }), g), /invalid_cover/);
  assert.throws(() => validateDecision(decision(g, { proposals: { gallery: [candidate, candidate] } }), g), /invalid_gallery/);
  assert.throws(() => validateDecision(decision(g, { status: "dismissed", proposals: { cover: candidate } }), g), /dismissal/);
  assert.equal(validateDecision(decision(g, { proposals: { cover: candidate } }), g).proposals.cover.url, candidate.url);
});
test("unknown trailer title is allowed only as a proposal, never as an approval", () => {
  const g = game(), trailer = { url: "https://www.youtube.com/watch?v=abcdefghijk", source: "https://example.com/game", note: "Official iframe; exact title not yet confirmed", title: "" };
  assert.equal(validateDecision(decision(g, { status: "proposed", proposals: { trailer } }), g).proposals.trailer.title, "");
  assert.throws(() => validateDecision(decision(g, { status: "approved", proposals: { trailer } }), g), /missing_trailer_title/);
  assert.throws(() => validateDecision(decision(g, { status: "proposed", proposals: { trailer: { ...trailer, title: undefined } } }), g), /missing_trailer_title/);
});
test("populated filtering precedes limit; settled media is required before batch reservation", () => {
  const g = game(), other = { ...game(), id: "other", provenance: { mediaRefinement: { version: 2 } } };
  g.provenance.mediaRefinement = { version: 1 };
  const empty = { id: "queued", provenance: { mediaRefinement: { version: 2 } } };
  const selected = selectReviewGames({ games: [empty, g, other] }, { populated: true, targetMediaVersion: 2, limit: 1 });
  assert.deepEqual(selected.map((x) => x.id), ["other"]);
  const pending = pendingReviewGames([g, other], [decision(g)], { all: true });
  assert.deepEqual(pending.map((x) => x.id), ["other"]);
  const reservations = new Set();
  assert.equal(reserveBatch([g, other], reservations, new Set(), 1)[0].id, g.id);
  assert.equal(reserveBatch([g, other], reservations, new Set(), 1)[0].id, other.id);
  assert.equal(reserveBatch([g, other], reservations, new Set(), 1).length, 0);
});
test("idle worker remains available while the other slot is reserved or running", () => {
  assert.equal(idleWorkerDisposition(false, 8, 0), "wait");
  assert.equal(idleWorkerDisposition(false, 0, 1), "wait");
  assert.equal(idleWorkerDisposition(false, 0, 0), "stop");
  assert.equal(idleWorkerDisposition(true, 8, 1), "stop");
  const reserved = new Set(), first = game();
  reserveBatch([first], reserved, new Set(), 10);
  assert.equal(reserveBatch([first], reserved, new Set(), 10).length, 0);
  assert.equal(idleWorkerDisposition(false, reserved.size, 1), "wait");
  // More games become eligible while the first child is still running.
  const next = { ...game(), id: "next" };
  assert.deepEqual(reserveBatch([first, next], reserved, new Set(), 10).map((g) => g.id), ["next"]);
});
test("required visual inspection is not satisfied by a source-only review or an unsupported flag", () => {
  const g = game(), reviewed = decision(g);
  assert.equal(pendingReviewGames([g], [reviewed], { all: true }).length, 0);
  assert.equal(pendingReviewGames([g], [reviewed], { all: true, requireVisual: true }).length, 1);
  reviewed.visualInspected = true;
  assert.equal(hasVisualReview(reviewed), false);
  assert.equal(pendingReviewGames([g], [reviewed], { all: true, requireVisual: true }).length, 1);
  reviewed.evidence.push({ kind: "visual", source: "/actual-sheet.webp", note: "Cover and gallery inspected" });
  assert.equal(hasVisualReview(reviewed), true);
  assert.equal(pendingReviewGames([g], [reviewed], { all: true, requireVisual: true }).length, 0);
});
test("gallery replacement needs visual evidence for each proposed image and approval", () => {
  const g = game(), candidate = { url: "https://example.com/shot.webp", source: "https://example.com/game", note: "Correct edition" };
  const replacement = decision(g, { visualInspected: true, status: "approved", proposals: { gallery: [candidate], galleryMode: "replace" },
    evidence: [{ kind: "visual", source: "/local/old-sheets.webp", note: "Old gallery wrong" }] });
  assert.throws(() => validateDecision(replacement, g), /candidate_visual_evidence/);
  replacement.evidence.push({ kind: "visual", source: candidate.url, note: "New image visually matches original game" });
  assert.equal(validateDecision(replacement, g).proposals.galleryMode, "replace");
  replacement.status = "proposed";
  assert.throws(() => validateDecision(replacement, g), /visual_approval/);
});
test("audit/export/import write sidecars and preserve the catalog byte for byte", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-review-test-"));
  try {
    const g = game(), original = JSON.stringify({ games: [g] });
    await writeFile(join(dir, "catalog.json"), original);
    await main(["audit", "--dir", dir]);
    await main(["export", "--dir", dir, "--output", join(dir, "batch.json")]);
    const batch = JSON.parse(await readFile(join(dir, "batch.json"), "utf8"));
    assert.equal(batch.llmExecuted, false); assert.equal(batch.games.length, 1);
    await writeFile(join(dir, "decision.json"), JSON.stringify({ schema: 1, decisions: [decision(g)] }));
    await main(["import", "--dir", dir, "--input", join(dir, "decision.json")]);
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), original);
    assert.equal((await readdir(join(dir, "review"))).filter((f) => f.startsWith("decisions-")).length, 1);
    await main(["audit", "--dir", dir]);
    const audit = JSON.parse(await readFile(join(dir, "review", "audit.json"), "utf8"));
    assert.equal(audit.items[0].decision.status, "incomplete"); assert.equal(audit.items[0].decision.stale, false);
    await main(["export", "--dir", dir, "--output", join(dir, "next.json")]);
    assert.equal(JSON.parse(await readFile(join(dir, "next.json"), "utf8")).games.length, 0);
    await main(["export", "--dir", dir, "--retry-incomplete", "--output", join(dir, "retry.json")]);
    assert.equal(JSON.parse(await readFile(join(dir, "retry.json"), "utf8")).games.length, 1);
    await assert.rejects(main(["audit", "--dir", dir, "--output", join(dir, "catalog.json")]), /cannot_overwrite/);
    assert.equal(await readFile(join(dir, "catalog.json"), "utf8"), original);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("contact sheets contain cover + five local screenshots with explicit decode status", async () => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-review-sheets-"));
  try {
    const g = game(), hash = "a".repeat(64);
    await mkdir(join(dir, "covers")); await mkdir(join(dir, "screenshots", g.id), { recursive: true });
    const bytes = await sharp({ create: { width: 20, height: 30, channels: 3, background: "red" } }).webp().toBuffer();
    await writeFile(join(dir, "covers", `${g.id}.webp`), bytes);
    await writeFile(join(dir, "screenshots", g.id, `${hash}.webp`), bytes);
    g.screenshot_urls = [`/api/local-catalog/${g.id}/screenshots/${hash}`, "https://example.com/external.webp"];
    const result = await contactSheets([g], dir, join(dir, "sheets"));
    assert.equal(result[0].games[0].imageStatus, "loaded");
    assert.equal(result[0].games[0].gallery[0].status, "loaded");
    assert.equal(result[0].games[0].gallery[1].status, "missing_or_nonlocal");
    assert.equal(JSON.parse(await readFile(join(dir, "sheets", "manifest.json"), "utf8")).visualReviewPerformed, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("LLM output must cover every requested identity and cannot self-report another execution", () => {
  const g = game(), execution = { id: "actual-execution", model: "luna", effort: "high" };
  assert.throws(() => normalizeResult({ schema: 1, decisions: [] }, [g], execution), /entire_batch/);
  const output = normalizeResult({ schema: 1, decisions: [{ ...decision(g), reviewer: { kind: "human", name: "Fake" }, proposals: { cover: null, gallery: null, trailer: null } }] }, [g], execution);
  assert.equal(output.decisions[0].reviewer.executionId, "actual-execution");
  assert.equal(output.decisions[0].reviewer.kind, "llm");
  assert.equal(output.decisions[0].applied, false);
  const args = codexArgs({ model: "chosen-model", effort: "high", runDir: "/tmp/test", imagePaths: ["/tmp/sheet.webp"] });
  assert.ok(args.includes("--ignore-user-config")); assert.ok(args.includes("read-only")); assert.ok(args.includes("--image"));
  assert.equal(args[args.indexOf("--model") + 1], "chosen-model");
});
test("web call telemetry does not double-count start and completion events", () => {
  const seen = new Set();
  observeToolEvent({ type: "item.started", item: { id: "web1", type: "web_search" } }, seen);
  observeToolEvent({ type: "item.completed", item: { id: "web1", type: "web_search" } }, seen);
  observeToolEvent({ type: "item.completed", item: { id: "web2", type: "mcp_tool_call", tool: "web.run" } }, seen);
  observeToolEvent({ type: "item.completed", item: { id: "reasoning", type: "reasoning" } }, seen);
  assert.equal(seen.size, 2);
});
test("invalid media candidate quarantines only its decision, never identity or stale failures", () => {
  const good = game(), bad = { ...game(), id: "other-game" };
  const execution = { id: "actual", model: "luna", effort: "high" };
  const candidate = { url: "http://example.com/trailer.m4v", source: "https://example.com/game", title: "Trailer", note: "HTTP not allowed" };
  const raw = { schema: 1, decisions: [decision(good), decision(bad, { status: "proposed", proposals: { trailer: candidate } })] };
  assert.throws(() => normalizeResult(raw, [good, bad], execution), /invalid_trailer_candidate/);
  const options = { quarantineInvalidCandidates: true };
  const result = normalizeResult(raw, [good, bad], execution, options);
  assert.equal(result.decisions.length, 1);
  assert.equal(result.decisions[0].gameId, good.id);
  assert.deepEqual(result.rejectedDecisions, [{ gameId: bad.id, reason: "invalid_trailer_candidate" }]);
  assert.equal(raw.decisions[1].proposals.trailer.url, candidate.url);
  const allBad = normalizeResult({ schema: 1, decisions: [raw.decisions[1]] }, [bad], execution, options);
  assert.equal(allBad.decisions.length, 0);
  raw.decisions[1].fingerprint = "stale";
  assert.throws(() => normalizeResult(raw, [good, bad], execution, options), /stale_or_unknown/);
  raw.decisions[1].gameId = "not-in-batch";
  assert.throws(() => normalizeResult(raw, [good, bad], execution, options), /stale_or_unknown/);
});

test("a year derived from rows already on the record keeps the media review valid", async () => {
  const { reviewFingerprint: fingerprint } = await import("./review.mjs");
  const { markDerivedYear } = await import("./policy.mjs");
  const before = { id: "g", qid: "Q1", title: "Game", platforms: ["PC"], release_year: null, image_url: "/cover", provenance: {} };
  const reviewed = fingerprint(before);
  const after = structuredClone(before);
  after.release_year = 1998;
  markDerivedYear(after.provenance, { year: 1998, basis: "earliest-publication" }, null);
  assert.equal(fingerprint(after), reviewed);
  // A different year later (new evidence) or a full release is a real change.
  assert.notEqual(fingerprint({ ...after, release_year: 1999 }), reviewed);
  markDerivedYear(after.provenance, { year: 1998, basis: "full-release" }, null);
  assert.notEqual(fingerprint(after), reviewed);
  // Media changes still make the review stale.
  assert.notEqual(fingerprint({ ...before, trailer_url: "https://www.youtube.com/watch?v=abcdefghijk" }), reviewed);
});
