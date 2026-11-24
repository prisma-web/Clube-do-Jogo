// Model pilot for the Refino LLM step. Never writes catalog.json or review/ sidecars:
// everything lands in --out (default <dir>/pilot/<date>). Dry-run unless --execute.
//
//   pilot.mjs review   --ids-file ids.json --label sonnet --provider claude --model claude-sonnet-5-5 [--execute]
//   pilot.mjs synopsis --ids-file ids.json --label synopsis-sonnet --model claude-sonnet-5-5 [--execute]
//   pilot.mjs compare  [--check-urls]   → <out>/comparison.json + comparison.md
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { main as reviewMain, readReviewRecords } from "./review.mjs";
import { main as reviewLlmMain } from "./review-llm.mjs";
import { executeReview, providerConfig, DEFAULT_PROVIDER } from "./llm-providers.mjs";
import { trailerScore } from "./media.mjs";

const object = (properties) => ({ type: "object", additionalProperties: false, properties, required: Object.keys(properties) });
export const synopsisSchema = object({
  schema: { type: "integer", enum: [1] },
  items: { type: "array", items: object({
    gameId: { type: "string" },
    synopsisPtBr: { type: "string" },
    sourceLanguage: { type: "string", enum: ["en", "pt", "other", "none"] },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    notes: { type: "string" },
  }) },
});

export const SYNOPSIS_SYSTEM = "Você é editor de um catálogo de jogos em português do Brasil. Escreve sinopses originais, factuais e neutras. Responda apenas com o JSON do schema.";
export function synopsisPrompt(games) {
  return `Escreva uma sinopse ORIGINAL em português do Brasil para cada jogo abaixo.

Regras:
- 2 a 4 frases, 45 a 90 palavras. Diga o que o jogador faz, o cenário/premissa e o gênero; mencione plataformas só se for relevante.
- Use o texto de referência apenas como fonte de FATOS. Não traduza frase a frase nem copie sequências de palavras: reescreva com estrutura e vocabulário próprios. Nada de citações.
- Não invente fatos que não estejam na referência ou nos metadados (datas, nomes, prêmios, notas, vendas). Se a referência for fraca, seja genérico e marque confidence=low.
- Tom informativo, sem superlativos de marketing ("o melhor", "imperdível"), sem spoilers de enredo além da premissa.
- Português brasileiro natural (ex.: "celular", "tela", "fase"), títulos próprios no original.
- sourceLanguage: idioma do texto de referência (en, pt, other, none). notes: problemas encontrados (ex.: referência descreve outra edição), ou "".

Jogos:
${JSON.stringify(games, null, 1)}`;
}

/** Share of the candidate's word trigrams that also occur in the source (0 = fully original). */
export function trigramOverlap(candidate, source) {
  const grams = (text) => {
    const words = String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g) || [];
    return new Set(words.slice(2).map((_, i) => words.slice(i, i + 3).join(" ")));
  };
  const a = grams(candidate), b = grams(source);
  if (!a.size) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared++;
  return shared / a.size;
}

const STOP_PT = /\b(o|a|os|as|um|uma|de|do|da|dos|das|em|no|na|nos|nas|que|com|para|por|se|seu|sua|é|são|jogo|jogador)\b/g;
const STOP_EN = /\b(the|a|an|of|in|on|and|to|is|are|with|for|by|his|her|their|game|player|players)\b/g;
export const looksPortuguese = (text) => {
  const t = ` ${String(text || "").toLowerCase()} `;
  return (t.match(STOP_PT) || []).length > (t.match(STOP_EN) || []).length;
};

async function json(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (fallback !== undefined && error.code === "ENOENT") return fallback; throw error; }
}

async function readIds(path) {
  const data = await json(resolve(path));
  const ids = (Array.isArray(data) ? data : data.games || []).map((entry) => typeof entry === "string" ? entry : entry.id);
  if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length) throw new Error("ids_file_must_list_1_to_10_unique_games");
  return ids;
}

async function review(values, dir, out) {
  const ids = await readIds(values["ids-file"]);
  const label = values.label || values.model || "run";
  const runOut = join(out, label);
  await mkdir(runOut, { recursive: true });
  const batch = join(runOut, `batch-${Date.now()}.json`);
  const log = console.log; let exported;
  console.log = (line) => { exported = JSON.parse(line); };
  try {
    await reviewMain(["export", "--dir", dir, "--limit", "10000", "--all", "--force-review", "--count", String(ids.length),
      "--output", batch, ...ids.flatMap((id) => ["--id", id])]);
  } finally { console.log = log; }
  if (exported.games !== ids.length) throw new Error(`export_selected_${exported.games}_of_${ids.length}`);
  await reviewLlmMain(["--dir", dir, "--input", batch, "--provider", values.provider, ...(values.model ? ["--model", values.model] : []),
    "--effort", values.effort, "--timeout-minutes", values["timeout-minutes"], "--pilot-dir", runOut, "--blind",
    ...(values["budget-usd"] ? ["--budget-usd", values["budget-usd"]] : []), ...(values.execute ? ["--execute"] : [])]);
}

async function synopsis(values, dir, out) {
  const ids = await readIds(values["ids-file"]);
  const label = values.label || `synopsis-${values.model || "default"}`;
  const config = providerConfig({ provider: values.provider, model: values.model, effort: values.effort });
  const catalog = await json(join(dir, "catalog.json"));
  const byId = new Map(catalog.games.map((game) => [game.id, game]));
  const games = ids.map((id) => {
    const game = byId.get(id);
    if (!game) throw new Error(`unknown_game:${id}`);
    return { gameId: id, title: game.title, platforms: game.platforms || [], genres: game.genres || [],
      releaseYear: game.release_year || null, developers: game.developers || [], publishers: game.publishers || [],
      reference: { text: game.description || "", source: game.provenance?.synopsis?.source || game.provenance?.synopsis?.url || null } };
  });
  const prompt = synopsisPrompt(games);
  if (!values.execute) { console.log(JSON.stringify({ ...config, label, games: games.length, promptChars: prompt.length, executed: false })); return; }
  const runOut = join(out, label);
  await mkdir(runOut, { recursive: true });
  await writeFile(join(runOut, "synopsis-prompt.txt"), prompt);
  const started = new Date().toISOString();
  const { output, telemetry } = await executeReview(values.provider, { prompt, system: SYNOPSIS_SYSTEM, schema: synopsisSchema,
    images: [], tools: [], runDir: runOut, dataDir: dir, model: config.model, fallbackModel: config.fallbackModel, effort: config.effort,
    timeoutMs: Number(values["timeout-minutes"]) * 60_000, budgetUsd: values["budget-usd"] ? Number(values["budget-usd"]) : null });
  const items = (output.items || []).map((item) => {
    const source = byId.get(item.gameId)?.description || "";
    const words = item.synopsisPtBr.trim().split(/\s+/).length;
    return { ...item, title: byId.get(item.gameId)?.title, words, trigramOverlapWithSource: Number(trigramOverlap(item.synopsisPtBr, source).toFixed(3)),
      portugueseHeuristic: looksPortuguese(item.synopsisPtBr), sourceText: source };
  });
  const missing = ids.filter((id) => !items.some((item) => item.gameId === id));
  const result = { schema: 1, label, startedAt: started, finishedAt: new Date().toISOString(), ...config, telemetry, missing, items };
  await writeFile(join(runOut, "synopsis.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ label, items: items.length, missing, costUsd: telemetry.costUsd, durationMs: telemetry.durationMs }));
}

async function oembed(url) {
  // youtube.com may be unreachable (DNS-blocked on some machines): noembed.com proxies the same oEmbed data.
  for (const [via, endpoint] of [["youtube", "https://www.youtube.com/oembed?format=json&url="], ["noembed", "https://noembed.com/embed?url="]]) {
    try {
      const response = await fetch(endpoint + encodeURIComponent(url), { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) return { via, status: response.status };
      const data = await response.json();
      return data.error ? { via, status: 404, error: data.error } : { via, data };
    } catch (error) { if (via === "noembed") return { via, error: error.message }; }
  }
}
async function checkTrailer(url, game) {
  const { via, data, status, error } = await oembed(url);
  if (!data) return { ok: false, via, status, error };
  return { ok: Boolean(trailerScore(data, game, { official: false })), via, title: data.title, channel: data.author_name };
}
async function checkImage(url) {
  try {
    const response = await fetch(url, { method: "GET", headers: { range: "bytes=0-2047", "user-agent": "catalog-pilot/1" }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
    const type = response.headers.get("content-type") || "";
    return { ok: response.ok && type.startsWith("image/"), status: response.status, type };
  } catch (error) { return { ok: false, error: error.message }; }
}

async function compare(values, dir, out) {
  const catalog = await json(join(dir, "catalog.json"));
  const byId = new Map(catalog.games.map((game) => [game.id, game]));
  const luna = new Map((await readReviewRecords(join(dir, "review"))).map((decision) => [decision.gameId, decision]));
  const labels = (await readdir(out, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const models = [], synopses = [];
  for (const label of labels) {
    const runs = await readdir(join(out, label, "runs")).catch(() => []);
    for (const run of runs.sort()) {
      const execution = await json(join(out, label, "runs", run, "execution.json"));
      const decisions = await json(join(out, label, "runs", run, "decisions.json"), null);
      models.push({ label, run, execution, decisions });
    }
    // Latest run per label, at <out>/<label>/decisions.json, is what the local studio UI reads.
    const latest = models.filter((m) => m.label === label && m.decisions).at(-1);
    if (latest) await writeFile(join(out, label, "decisions.json"), JSON.stringify(latest.decisions, null, 2));
    const syn = await json(join(out, label, "synopsis.json"), null);
    if (syn) synopses.push(syn);
  }
  const ids = [...new Set(models.flatMap((m) => m.decisions?.decisions.map((d) => d.gameId) || []).concat(
    models.flatMap((m) => m.decisions?.rejectedDecisions?.map((d) => d.gameId) || [])))];
  const summarize = (decision) => decision ? { status: decision.status, proposals: Object.keys(decision.proposals || {}).filter((k) => k !== "galleryMode"),
    trailer: decision.proposals?.trailer?.url || null, cover: decision.proposals?.cover?.url || null,
    gallery: (decision.proposals?.gallery || []).map((c) => c.url), note: decision.note } : null;
  const games = [];
  for (const id of ids) {
    const game = byId.get(id), row = { id, title: game?.title, luna: summarize(luna.get(id)), models: {} };
    for (const m of models) {
      const decision = m.decisions?.decisions.find((d) => d.gameId === id);
      const rejected = m.decisions?.rejectedDecisions?.find((d) => d.gameId === id);
      const entry = decision ? summarize(decision) : rejected ? { status: "rejected", reason: rejected.reason } : null;
      if (entry && values["check-urls"] && game) {
        if (entry.trailer) entry.trailerCheck = await checkTrailer(entry.trailer, game);
        if (entry.cover) entry.coverCheck = await checkImage(entry.cover);
        if (entry.gallery?.length) entry.galleryCheck = await Promise.all(entry.gallery.map(checkImage));
      }
      if (entry) entry.agreesWithLuna = entry.status === row.luna?.status;
      row.models[m.label] = entry;
    }
    if (values["check-urls"] && row.luna?.trailer && game) row.luna.trailerCheck = await checkTrailer(row.luna.trailer, game);
    games.push(row);
  }
  const totals = models.map((m) => {
    const e = m.execution, rows = games.map((g) => g.models[m.label]).filter(Boolean);
    const trailers = rows.filter((r) => r.trailer), validTrailers = rows.filter((r) => r.trailerCheck?.ok);
    return { label: m.label, provider: e.provider, model: e.model, effort: e.effort, status: e.status, error: e.error || null,
      games: e.games, valid: m.decisions?.decisions.length ?? 0, rejected: m.decisions?.rejectedDecisions?.length ?? 0,
      agreement: rows.filter((r) => r.agreesWithLuna).length, durationS: e.durationMs ? Math.round(e.durationMs / 1000) : null,
      inputTokens: e.usage?.inputTokens ?? null, cachedInputTokens: e.usage?.cachedInputTokens ?? null, outputTokens: e.usage?.outputTokens ?? null,
      webToolCalls: e.webToolCalls ?? null, turns: e.turns ?? null, costUsd: e.costUsd ?? null,
      statuses: rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {}),
      trailerProposals: trailers.length, trailerProposalsValid: values["check-urls"] ? validTrailers.length : null,
      imageProposals: rows.reduce((n, r) => n + (r.cover ? 1 : 0) + (r.gallery?.length || 0), 0) };
  });
  const lunaRows = games.map((g) => g.luna).filter(Boolean);
  const lunaTotals = { label: "luna (Codex, gpt-5.6-luna/high, Oct 4)", statuses: lunaRows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {}),
    trailerProposals: lunaRows.filter((r) => r.trailer).length, trailerProposalsValid: values["check-urls"] ? lunaRows.filter((r) => r.trailerCheck?.ok).length : null,
    imageProposals: lunaRows.reduce((n, r) => n + (r.cover ? 1 : 0) + (r.gallery?.length || 0), 0) };
  const result = { schema: 1, createdAt: new Date().toISOString(), totals, luna: lunaTotals, games,
    synopses: synopses.map((s) => ({ label: s.label, model: s.model, telemetry: s.telemetry, missing: s.missing,
      items: s.items.map(({ sourceText, ...item }) => item) })) };
  await writeFile(join(out, "comparison.json"), JSON.stringify(result, null, 2));
  const md = [`# Pilot comparison (${result.createdAt})`, "",
    "| run | model | valid/games | agree w/ Luna | statuses | trailer props (valid) | image props | time s | in tok (cached) | out tok | web | cost USD |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...totals.map((t) => `| ${t.label} | ${t.model} | ${t.valid}/${t.games} | ${t.agreement} | ${JSON.stringify(t.statuses)} | ${t.trailerProposals} (${t.trailerProposalsValid ?? "?"}) | ${t.imageProposals} | ${t.durationS ?? "?"} | ${t.inputTokens ?? "?"} (${t.cachedInputTokens ?? "?"}) | ${t.outputTokens ?? "?"} | ${t.webToolCalls ?? "?"} | ${t.costUsd?.toFixed?.(3) ?? "?"} |`),
    `| luna | gpt-5.6-luna | – | – | ${JSON.stringify(lunaTotals.statuses)} | ${lunaTotals.trailerProposals} (${lunaTotals.trailerProposalsValid ?? "?"}) | ${lunaTotals.imageProposals} | – | – | – | – | – |`,
    "", "## Per game", "",
    `| game | luna | ${models.map((m) => m.label).join(" | ")} |`, `|---|---|${models.map(() => "---").join("|")}|`,
    ...games.map((g) => `| ${g.title} | ${g.luna?.status || "–"}${g.luna?.proposals?.length ? ` +${g.luna.proposals.join("+")}` : ""} | ${models.map((m) => {
      const e = g.models[m.label];
      return e ? `${e.status}${e.proposals?.length ? ` +${e.proposals.join("+")}` : ""}${e.trailerCheck ? (e.trailerCheck.ok ? " ✓" : " ✗") : ""}` : "–";
    }).join(" | ")} |`)].join("\n");
  await writeFile(join(out, "comparison.md"), md + "\n");
  console.log(md);
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    dir: { type: "string", default: process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp" },
    out: { type: "string" }, "ids-file": { type: "string" }, label: { type: "string" },
    provider: { type: "string", default: DEFAULT_PROVIDER }, model: { type: "string" },
    effort: { type: "string", default: "high" }, "timeout-minutes": { type: "string", default: "25" },
    "budget-usd": { type: "string" }, execute: { type: "boolean", default: false },
    "check-urls": { type: "boolean", default: false },
  } });
  const [command] = positionals;
  const dir = resolve(values.dir), out = resolve(values.out || join(dir, "pilot", new Date().toISOString().slice(0, 10)));
  if (command === "review") return review(values, dir, out);
  if (command === "synopsis") return synopsis(values, dir, out);
  if (command === "compare") return compare(values, dir, out);
  throw new Error("usage: pilot.mjs review|synopsis|compare [--ids-file f] [--label l] [--provider p] [--model m] [--execute]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
