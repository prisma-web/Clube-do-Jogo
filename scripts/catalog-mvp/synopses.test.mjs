import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyGeneratedDraft, coverage, detectLanguage, displaySynopsis, generatedEntry, migrateGame, needsGeneration,
  referenceFor, rejectCollectedSynopsis, reviewSynopsis, setCollectedSynopsis, sha256, sourceSynopsisText, syncDescription,
} from "./synopses.mjs";
import { main, planMigration, selectForGeneration } from "./synopsis-i18n.mjs";
import { reviewFingerprint } from "./review.mjs";
import { fileCatalogDescription } from "../../apps/web/src/lib/file-catalog.ts";
import { displaySynopsis as studioDisplay, reviewFingerprint as studioFingerprint, synopsisCoverage } from "../../apps/web/src/components/catalog-mvp/studio-model.ts";

const id = (n) => `00000000-0000-5000-8000-${String(n).padStart(12, "0")}`;
const EN = "Quake is a first-person shooter game in which the player explores levels, fights monsters and finds keys to reach the exit of each map. The game features a campaign with four episodes that mixes military bases with dark medieval settings, plus cooperative play.";
const PT = "Em Quake, o jogador percorre fases em três dimensões, enfrenta monstros e procura chaves para chegar à saída de cada mapa. A campanha para um jogador tem quatro episódios e mistura bases militares com cenários medievais, além de partidas cooperativas e disputas de deathmatch.";
const legacy = (n, patch = {}) => ({ id: id(n), qid: `Q${n}`, title: `Game ${n}`, description: EN, platforms: ["PC"], genres: ["FPS"],
  image_url: "/cover", screenshot_urls: [], trailer_url: null, readiness: "ready", revision: 3,
  provenance: { synopsis: { source: "https://en.wikipedia.org/wiki/Quake", method: "Extrato introdutório da Wikipédia; sem reescrita",
    license: "CC BY-SA 4.0", attribution: "Wikipedia contributors" } }, ...patch });
const execution = { provider: "claude_code", model: "claude-sonnet-5-5", effort: "medium", runId: "run/batch-001-pt-BR" };
const draftFor = (game, text = PT, item = { confidence: "high", notes: "" }) =>
  generatedEntry({ text, language: "pt-BR", reference: referenceFor(game, "pt-BR"), referenceLanguage: "en", execution, item, at: "2026-11-23T00:00:00.000Z" });

test("language detection keeps the studio heuristic and marks undetermined texts low-confidence", () => {
  assert.equal(detectLanguage(EN).language, "en");
  assert.equal(detectLanguage(PT).language, "pt-BR");
  assert.equal(detectLanguage(PT).detection.confidence, "medium");
  assert.deepEqual([detectLanguage("Aperte os cintos e cause confusão").language, detectLanguage("Reviva Half-Life.").detection.confidence], ["pt-BR", "low"]);
  assert.equal(detectLanguage(""), null);
});

test("migration moves description to its language with provenance, losing nothing and keeping fingerprints", () => {
  const games = [legacy(1), legacy(2, { description: PT }), legacy(3, { description: "", readiness: "collected" }),
    legacy(4, { description: PT, provenance: { synopsis: { source: "https://en.wikipedia.org/wiki/X", method: "Texto do catálogo inicial revisado; importado do snapshot de 08/09, sem nova chamada de LLM." } } })];
  const before = games.map((game) => [game.description, reviewFingerprint(game)]);
  const report = planMigration(games, "2026-11-23T00:00:00.000Z");
  assert.deepEqual([report.migrated, report.withoutSynopsis, report.byLanguage], [3, 1, { "pt-BR": 2, en: 1 }]);
  assert.deepEqual([report.displayMismatches, report.fingerprintChanges], [[], []]);
  games.forEach((game, index) => {
    assert.equal(game.description, before[index][0]);
    assert.equal(reviewFingerprint(game), before[index][1]);
  });
  const en = games[0].synopses.languages.en;
  assert.deepEqual([games[0].synopses.original, en.kind, en.status, en.approvedBy, en.source.license, en.source.url],
    ["en", "verbatim_extract", "approved", "collector", "CC BY-SA 4.0", "https://en.wikipedia.org/wiki/Quake"]);
  assert.equal(games[2].synopses, undefined);
  // The 08/09 seed texts were written by the track A LLM: recorded as rewrites, still shown.
  assert.deepEqual([games[3].synopses.languages["pt-BR"].kind, games[3].synopses.languages["pt-BR"].llm.model], ["original_rewrite", "gpt-5.6-luna"]);
  assert.equal(planMigration(games, "later").migrated, 0, "idempotent");
});

test("display rule: approved pt-BR, otherwise the original; drafts and English rewrites never show", () => {
  const game = legacy(1);
  migrateGame(game);
  assert.deepEqual(displaySynopsis(game), { language: "en", text: EN, reason: "original" });
  assert.equal(needsGeneration(game, "pt-BR"), true);
  assert.equal(needsGeneration(game, "en"), false);
  assert.equal(applyGeneratedDraft(game, draftFor(game)).ok, true);
  assert.equal(displaySynopsis(game).language, "en", "draft is not shown");
  assert.equal(game.description, EN);
  assert.equal(needsGeneration(game, "pt-BR"), false, "a draft is never overwritten");
  const record = reviewSynopsis(game, { language: "pt-BR", action: "approve", expected: "2026-11-23T00:00:00.000Z" }, "2026-11-24T00:00:00.000Z");
  assert.deepEqual([record.displayChanged, game.description, game.revision], [true, PT, 4]);
  assert.equal(sourceSynopsisText(game), EN, "the media-review fingerprint keeps the original");
  reviewSynopsis(game, { language: "pt-BR", action: "reject", note: "tom" }, "2026-11-25T00:00:00.000Z");
  assert.deepEqual([game.description, game.revision], [EN, 5]);
  // Portuguese original + English rewrite: the English text is never the one displayed.
  const pt = legacy(2, { description: PT });
  migrateGame(pt);
  const english = generatedEntry({ text: EN, language: "en", reference: referenceFor(pt, "en"), referenceLanguage: "pt-BR", execution, item: { confidence: "high" }, at: "x" });
  applyGeneratedDraft(pt, english);
  english.status = "approved";
  syncDescription(pt);
  assert.equal(displaySynopsis(pt).text, PT);
});

test("review actions validate state, record an audit trail and protect the original", () => {
  const game = legacy(1);
  migrateGame(game);
  applyGeneratedDraft(game, draftFor(game));
  assert.throws(() => reviewSynopsis(game, { language: "en", action: "reject" }), /original_text_is_reviewed_by_the_collector/);
  assert.throws(() => reviewSynopsis(game, { language: "pt-BR", action: "approve", expected: "stale" }), /synopsis_changed_meanwhile/);
  assert.throws(() => reviewSynopsis(game, { language: "pt-BR", action: "edit", text: " " }), /edit_text/);
  const edit = reviewSynopsis(game, { language: "pt-BR", action: "edit", text: `${PT} Editado.` }, "t1");
  assert.deepEqual([edit.previousText, edit.to.status, game.synopses.languages["pt-BR"].edited, edit.displayChanged], [PT, "draft", true, false]);
  assert.equal(edit.to.textSha256, sha256(`${PT} Editado.`));
  // A changed reference makes approval refuse until the text is regenerated.
  game.synopses.languages.en.text = `${EN} Changed.`;
  assert.throws(() => reviewSynopsis(game, { language: "pt-BR", action: "approve" }), /reference_changed_regenerate/);
});

test("generated drafts carry provenance and quality flags; stale or present targets are skipped", () => {
  const game = legacy(1);
  migrateGame(game);
  const copied = draftFor(game, EN, { confidence: "low", notes: "weak" });
  assert.deepEqual(copied.llm.flags.sort(), ["high_overlap", "language_mismatch", "low_confidence"]);
  assert.deepEqual([copied.kind, copied.status, copied.basedOn.language, copied.source.license, copied.llm.model],
    ["original_rewrite", "draft", "en", "CC BY-SA 4.0", "claude-sonnet-5-5"]);
  const entry = draftFor(game);
  game.synopses.languages.en.text = "Other reference text about the game and the player.";
  assert.deepEqual(applyGeneratedDraft(game, entry), { ok: false, reason: "reference_changed" });
});

test("collector writes go through the model: new originals, replacements and rejections", () => {
  const game = legacy(5, { description: "", readiness: "collected", provenance: {} });
  setCollectedSynopsis(game, EN, { source: "https://store.steampowered.com/app/1/", method: "Steam" });
  assert.deepEqual([game.description, game.synopses.original, game.provenance.synopsis.method], [EN, "en", "Steam"]);
  applyGeneratedDraft(game, draftFor(game));
  reviewSynopsis(game, { language: "pt-BR", action: "approve" });
  rejectCollectedSynopsis(game, "describes another edition");
  assert.deepEqual([game.synopses.languages.en.status, game.synopses.languages["pt-BR"].status, game.description], ["rejected", "rejected", ""]);
  setCollectedSynopsis(game, PT, { source: "https://example.com", method: "official" });
  // The rejected English original and the rejected pt-BR rewrite are both kept in `replaced`.
  assert.deepEqual([game.synopses.original, game.description, game.synopses.replaced.length, game.synopses.languages.en], ["pt-BR", PT, 2, undefined]);
  assert.equal(needsGeneration(game, "en"), true);
});

test("web projection and studio model apply the same display rule and fingerprint", () => {
  const games = [legacy(1), legacy(2, { description: PT }), legacy(3, { description: "" })];
  games.forEach((game) => migrateGame(game));
  applyGeneratedDraft(games[0], draftFor(games[0]));
  const cases = [structuredClone(games[0])];
  reviewSynopsis(games[0], { language: "pt-BR", action: "approve" });
  cases.push(games[0], games[1], games[2], { id: id(9), description: "Legacy only" },
    { ...structuredClone(games[0]), description: "stale derived field" });
  for (const game of cases) {
    const expected = displaySynopsis(game).text || (game.synopses ? "" : game.description);
    assert.equal(fileCatalogDescription(game), expected);
    assert.deepEqual(studioDisplay(game), displaySynopsis(game));
    assert.equal(studioFingerprint(game), reviewFingerprint(game));
  }
});

test("coverage counts each language separately", () => {
  const games = [legacy(1), legacy(2, { description: PT }), legacy(3, { description: "" })];
  games.forEach((game) => migrateGame(game));
  applyGeneratedDraft(games[0], draftFor(games[0]));
  const result = coverage(games);
  assert.deepEqual(result.languages["pt-BR"], { total: 2, collected: 1, approvedRewrite: 0, draft: 1, rejected: 0, missing: 0, flagged: 0 });
  assert.deepEqual(result.languages.en, { total: 1, collected: 1, approvedRewrite: 0, draft: 0, rejected: 0, missing: 1, flagged: 0 });
  assert.deepEqual(result.display, { "pt-BR": 1, en: 1, none: 1 });
  assert.deepEqual(synopsisCoverage(games), result, "studio dashboard mirrors the CLI status");
});

async function fixture(games) {
  const dir = await mkdtemp(join(tmpdir(), "synopses-"));
  await writeFile(join(dir, "catalog.json"), JSON.stringify({ schema: 1, stats: {}, games, jobs: [] }));
  return dir;
}
const quiet = async (fn) => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };

test("generate: dry run by default, drafts only, budget cap, resumable, failures recorded", async () => {
  const games = [legacy(1), legacy(2), legacy(3, { description: PT }), legacy(4, { readiness: "review" })];
  games.forEach((game) => migrateGame(game));
  const dir = await fixture(games);
  try {
    const calls = [];
    const execute = async (provider, options) => {
      calls.push({ provider, options });
      const ids = [...options.prompt.matchAll(/"gameId": "([^"]+)"/g)].map((match) => match[1]);
      const text = options.system.startsWith("Você") ? PT : EN;
      return { output: { schema: 1, items: ids.filter((gid) => gid !== id(2)).map((gameId) => ({ gameId, synopsis: text, confidence: "high", notes: "" })) },
        telemetry: { costUsd: 0.01, durationMs: 5 } };
    };
    const plan = await quiet(() => main(["generate", "--dir", dir], { execute }));
    assert.deepEqual([plan.dryRun, plan.selected, plan.byLanguage, calls.length], [true, 3, { "pt-BR": 2, en: 1 }, 0]);
    const before = await readFile(join(dir, "catalog.json"), "utf8");
    const result = await quiet(() => main(["generate", "--dir", dir, "--execute", "--provider", "claude", "--model", "sonnet", "--budget-usd", "0.015"], { execute }));
    assert.equal(calls.length, 2, "second batch still within budget");
    assert.deepEqual(calls.map((call) => [call.options.tools, call.options.model, call.options.images]), [[[], "claude-sonnet-5-5", []], [[], "claude-sonnet-5-5", []]]);
    assert.equal(calls[1].options.budgetUsd, 0.005);
    assert.deepEqual([result.written, result.spentUsd], [2, 0.02]);
    const after = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    assert.notEqual(before, JSON.stringify(after));
    after.games.forEach((game, index) => assert.equal(game.description, games[index].description, "drafts never change what the app shows"));
    assert.equal(after.games[0].synopses.languages["pt-BR"].status, "draft");
    assert.equal(after.games[2].synopses.languages.en.status, "draft");
    const state = JSON.parse(await readFile(join(dir, "synopses", "state.json"), "utf8"));
    assert.equal(state.failed[`${id(2)}:pt-BR`].reason, "missing_from_output");
    const audit = (await readFile(join(dir, "synopses", "audit.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
    assert.deepEqual(audit.map((entry) => entry.action), ["draft", "draft"]);
    // Resume: nothing left except the failed game, which is skipped until --retry-failed.
    assert.equal((await quiet(() => main(["generate", "--dir", dir], { execute }))).selected, 0);
    assert.equal((await quiet(() => main(["generate", "--dir", dir, "--retry-failed"], { execute }))).selected, 1);
    // The budget stops before any call once it is spent.
    calls.length = 0;
    const capped = await quiet(() => main(["generate", "--dir", dir, "--execute", "--retry-failed", "--budget-usd", "0.0005"], { execute }));
    assert.deepEqual([calls.length, capped.stopped], [0, "budget"]);
    await assert.rejects(stat(join(dir, "worker.lock")));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("review CLI writes under the worker lock, refuses a busy catalog and appends the audit", async () => {
  const games = [legacy(1)];
  migrateGame(games[0]);
  applyGeneratedDraft(games[0], draftFor(games[0]));
  const dir = await fixture(games);
  try {
    await writeFile(join(dir, "worker.lock"), "1");
    const busy = await quiet(() => main(["review", "--dir", dir, "--id", id(1), "--language", "pt-BR", "--action", "approve"]));
    assert.equal(busy, null);
    await rm(join(dir, "worker.lock"));
    const record = await quiet(() => main(["review", "--dir", dir, "--id", id(1), "--language", "pt-BR", "--action", "approve", "--actor", "studio"]));
    assert.deepEqual([record.action, record.actor, record.displayChanged], ["approve", "studio", true]);
    const catalog = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
    assert.deepEqual([catalog.games[0].description, catalog.games[0].revision], [PT, 4]);
    const audit = (await readFile(join(dir, "synopses", "audit.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
    assert.equal(audit.at(-1).action, "approve");
    process.exitCode = 0;
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("selection follows catalog order, ready games and explicit ids", () => {
  const games = [legacy(1, { readiness: "review" }), legacy(2), legacy(3, { description: PT })];
  games.forEach((game) => migrateGame(game));
  assert.deepEqual(selectForGeneration(games, { languages: ["pt-BR", "en"], limit: 10 }).map((item) => [item.game.id, item.language]),
    [[id(2), "pt-BR"], [id(3), "en"]]);
  assert.deepEqual(selectForGeneration(games, { languages: ["pt-BR"], limit: 10, ids: new Set([id(1)]) }).map((item) => item.game.id), [id(1)]);
});
