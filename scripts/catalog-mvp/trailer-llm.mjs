// Bounded LLM search for trailers the programmatic passes cannot find (no key-less source
// lists them). One call covers up to ten games; the model only proposes a YouTube URL per
// game. Nothing is published here: proposals are staged in <data>/enrich/trailer-proposals.json
// and `enrich.mjs trailers` confirms each one through oEmbed and the title policy before
// `enrich.mjs apply` publishes it.
//
//   node scripts/catalog-mvp/trailer-llm.mjs --limit 30                      # plan only
//   node scripts/catalog-mvp/trailer-llm.mjs --limit 30 --provider claude --model fable --execute
//
// A ledger caps the total number of games ever sent (--max-games, default 150) and a game is
// asked once. Provider semantics are those of llm-providers.mjs (codex default, auto, claude).
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { DEFAULT_PROVIDER, executeReview, providerConfig } from "./llm-providers.mjs";
import { atomic, readJson } from "./enrich-lib.mjs";
import { youtubeId } from "./youtube.mjs";

export const TRAILER_PROPOSALS = "enrich/trailer-proposals.json";
const SYSTEM = "You find official video game trailers. You answer only with the requested JSON. You never invent a URL or a video ID: every URL you return was shown to you by a web search result in this conversation.";
export const proposalSchema = { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: {
  type: "object", additionalProperties: false, required: ["gameId", "url", "title", "channel", "note"], properties: {
    gameId: { type: "string" }, url: { type: ["string", "null"] }, title: { type: "string" }, channel: { type: "string" }, note: { type: "string" } } } } } };

export function trailerPrompt(games) {
  return [
    "For each game below, find ONE YouTube video that presents that exact game: its official launch, announcement or gameplay trailer, or, for older games, the original TV commercial or a publisher/archive upload of the original trailer.",
    "Rules:",
    "- Search the web (for example: \"<title>\" official trailer <platform or year>). One or two searches per game; move on when nothing reliable appears.",
    "- The video must be about this exact game and edition: not a sequel, remake, remaster, DLC, season update, review, longplay, let's play, fan trailer or parody.",
    "- Prefer the publisher's or platform holder's channel, then established archives (IGN, GameSpot, GameTrailers).",
    "- Copy the URL and the video title exactly as the search result shows them. If you did not see a result with a youtube.com/watch URL for the game, return url null. Never construct or guess a video ID.",
    "- `note`: one short sentence on why the video matches, or why none was found.",
    "Return one item per game, with the same gameId.",
    "",
    JSON.stringify(games, null, 1),
  ].join("\n");
}

/**
 * Ready games without a trailer, in catalog priority order, that were not asked before and
 * that the free passes (`enrich.mjs trailers`) already probed without finding one.
 */
export function selectGames(state, ledger, staged, limit, probed = {}) {
  return state.games.filter((game) => game.readiness === "ready" && !game.trailer_url && !ledger.asked[game.id] &&
    !staged.games[game.id] && probed[game.id] && !probed[game.id].candidate).slice(0, limit);
}

export async function main(args = process.argv.slice(2), { execute = executeReview } = {}) {
  const { values } = parseArgs({ args, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    execute: { type: "boolean", default: false }, limit: { type: "string", default: "10" },
    "batch-size": { type: "string", default: "10" }, "max-games": { type: "string", default: "150" },
    provider: { type: "string", default: process.env.CATALOG_LLM_PROVIDER || DEFAULT_PROVIDER }, model: { type: "string" },
    effort: { type: "string", default: "medium" }, "timeout-minutes": { type: "string", default: "15" }, "budget-usd": { type: "string" },
  } });
  const dir = resolve(values.dir), limit = Number(values.limit), size = Number(values["batch-size"]), cap = Number(values["max-games"]);
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(size) || size < 1 || size > 10 || !Number.isInteger(cap)) throw new Error("invalid_limit_or_batch_size");
  const config = providerConfig({ provider: values.provider, model: values.model, effort: values.effort });
  const ledgerPath = resolve(dir, "enrich/trailer-llm-ledger.json"), stagedPath = resolve(dir, TRAILER_PROPOSALS);
  const ledger = await readJson(ledgerPath, { schema: 1, asked: {}, runs: [] });
  const staged = await readJson(stagedPath, { schema: 1, games: {} });
  const state = await readJson(resolve(dir, "catalog.json"), null);
  const room = Math.max(0, cap - Object.keys(ledger.asked).length);
  const probed = (await readJson(resolve(dir, "enrich/trailers.json"), { games: {} })).games;
  const selected = selectGames(state, ledger, staged, Math.min(limit, room), probed);
  const plan = { execute: values.execute, provider: values.provider, model: config.model, effort: config.effort, selected: selected.length,
    askedSoFar: Object.keys(ledger.asked).length, maxGames: cap, first: selected.slice(0, 5).map((game) => game.title) };
  if (!values.execute || !selected.length) { console.log(JSON.stringify(plan)); return plan; }
  const report = { ...plan, batches: [], proposed: 0, costUsd: 0 };
  for (let index = 0; index < selected.length; index += size) {
    const batch = selected.slice(index, index + size);
    const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${index / size + 1}`;
    const runDir = join(dir, "enrich/trailer-llm/runs", runId);
    await mkdir(runDir, { recursive: true });
    const prompt = trailerPrompt(batch.map((game) => ({ gameId: game.id, title: game.title, year: game.release_year || null,
      platforms: (game.platforms || []).slice(0, 5), developers: (game.developers || []).slice(0, 2) })));
    await writeFile(join(runDir, "prompt.txt"), prompt);
    await writeFile(join(runDir, "schema.json"), JSON.stringify(proposalSchema));
    const started = new Date().toISOString();
    const execution = { ...config, runId, startedAt: started, games: batch.map((game) => game.id) };
    try {
      const outcome = await execute(values.provider, { prompt, system: SYSTEM, schema: proposalSchema, images: [], tools: ["WebSearch"],
        runDir, dataDir: dir, model: config.model, fallbackModel: config.fallbackModel, effort: config.effort,
        timeoutMs: Number(values["timeout-minutes"]) * 60_000, budgetUsd: values["budget-usd"] ? Number(values["budget-usd"]) : null });
      await writeFile(join(runDir, "raw-result.json"), JSON.stringify(outcome.output, null, 1));
      Object.assign(execution, { status: "completed", finishedAt: new Date().toISOString(), provider: outcome.provider || config.provider,
        model: outcome.model || config.model, telemetry: outcome.telemetry, ...(outcome.fallbackFrom ? { fallbackFrom: outcome.fallbackFrom } : {}) });
      const ids = new Set(batch.map((game) => game.id));
      let proposed = 0;
      for (const item of outcome.output?.items || []) {
        if (!ids.has(item?.gameId)) continue;
        const id = youtubeId(item.url || "");
        staged.games[item.gameId] = { at: execution.finishedAt, run: `enrich/trailer-llm/runs/${runId}`, reviewer: execution.model,
          id, url: id ? `https://www.youtube.com/watch?v=${id}` : null, title: String(item.title || ""), channel: String(item.channel || ""), note: String(item.note || "") };
        if (id) proposed++;
      }
      for (const game of batch) ledger.asked[game.id] = { at: execution.finishedAt, run: runId };
      execution.proposed = proposed;
      report.proposed += proposed; report.costUsd += outcome.telemetry?.costUsd || 0;
    } catch (error) {
      Object.assign(execution, { status: "failed", finishedAt: new Date().toISOString(), error: error.message.slice(0, 1500) });
    }
    await writeFile(join(runDir, "execution.json"), JSON.stringify(execution, null, 1));
    ledger.runs.push({ runId, status: execution.status, games: batch.length, proposed: execution.proposed || 0, model: execution.model,
      costUsd: execution.telemetry?.costUsd ?? null, durationMs: execution.telemetry?.durationMs ?? null });
    await atomic(stagedPath, staged);
    await atomic(ledgerPath, ledger);
    report.batches.push({ runId, status: execution.status, proposed: execution.proposed || 0, error: execution.error });
    // Quota or a broken CLI: stop instead of burning the remaining batches.
    if (execution.status === "failed") break;
  }
  console.log(JSON.stringify(report));
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
