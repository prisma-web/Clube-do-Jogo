// LLM execution providers for the Refino LLM step. Each provider runs ONE bounded request
// (prompt + contact-sheet images + JSON schema) and returns the structured output plus
// normalized telemetry. No provider may mutate the catalog; validation stays in review.mjs.
//
//   codex          Codex CLI (`codex exec`), local ChatGPT subscription. Default; gpt-6-luna, effort high.
//   auto           Codex first; Claude Code only when Codex is missing or out of quota. `model` is
//                  the Codex model, `fallbackModel` (CATALOG_FALLBACK_MODEL) the Claude one.
//   claude         Claude Code headless (`claude -p`), local Claude subscription.
//   anthropic-api  Messages API with ANTHROPIC_API_KEY. Paid: only when named explicitly, never by `auto`.
import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export const PROVIDERS = ["codex", "auto", "claude", "anthropic-api"];
export const DEFAULT_PROVIDER = "codex";
export const MODEL_ALIASES = { fable: "claude-fable-5-2", opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
/** Claude model `auto` falls back to: Fable has its own weekly window on the subscription. */
export const DEFAULT_FALLBACK_MODEL = "claude-fable-5-2";
const claudeModel = (model) => Boolean(MODEL_ALIASES[model]) || /^claude-/.test(String(model || ""));
const CODEX_PROVIDERS = ["codex", "auto"];
const DEFAULT_MODELS = { claude: "claude-opus-5-5", "anthropic-api": "claude-opus-5-5", codex: "gpt-6-luna", auto: "gpt-6-luna" };
const EXECUTION_PROVIDER = { claude: "claude_code", "anthropic-api": "anthropic_api", codex: "codex_cli" };
export const REVIEWER_NAMES = { claude_code: "Claude Code", anthropic_api: "Anthropic API", codex_cli: "Codex CLI" };
export const BLOCKED_DOMAINS = ["igdb.com", "rawg.io"];
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

/** USD per million tokens (first-party list prices; Haiku 5.5 prices apply to prompts ≤100K tokens). */
export const PRICES = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
export const WEB_SEARCH_USD = 10 / 1000;

export function resolveModel(provider, model) {
  if (!PROVIDERS.includes(provider)) throw new Error(`invalid_provider:${provider}`);
  if (CODEX_PROVIDERS.includes(provider)) {
    // A Claude name is never sent to Codex. `auto` keeps it for the fallback instead.
    if (claudeModel(model)) {
      if (provider === "codex") throw new Error(`model_provider_mismatch:${model} is a Claude model; use --provider claude or auto`);
      return DEFAULT_MODELS.auto;
    }
    return model || DEFAULT_MODELS[provider];
  }
  if (model && !claudeModel(model)) throw new Error(`model_provider_mismatch:${model} is not a Claude model; use --provider codex`);
  const chosen = model || DEFAULT_MODELS[provider];
  return MODEL_ALIASES[chosen] || chosen;
}
/** Claude model used when `auto` falls back: an explicit Claude `model`, the override, or Fable. */
export function resolveFallbackModel(model, override = process.env.CATALOG_FALLBACK_MODEL) {
  const chosen = claudeModel(model) ? model : override || DEFAULT_FALLBACK_MODEL;
  return MODEL_ALIASES[chosen] || chosen;
}

/** Configuration recorded in execution.json; `provider` keeps the historical naming. */
export function providerConfig({ provider = DEFAULT_PROVIDER, model, effort = "high" } = {}) {
  if (!PROVIDERS.includes(provider)) throw new Error(`invalid_provider:${provider}`);
  if (!EFFORTS.has(effort)) throw new Error("invalid_effort");
  return { provider: provider === "auto" ? EXECUTION_PROVIDER.codex : EXECUTION_PROVIDER[provider], providerOption: provider, model: resolveModel(provider, model), effort,
    ...(provider === "auto" ? { fallbackModel: resolveFallbackModel(model) } : {}),
    paidApi: provider === "anthropic-api" };
}

/** Estimated list-price cost of Messages API usage (cache writes at the 5-minute 1.25x rate). */
export function estimateCost(model, usage) {
  const price = PRICES[model];
  if (!price || !usage) return null;
  const m = 1_000_000;
  return ((usage.uncachedInputTokens || 0) * price.input + (usage.cacheWriteTokens || 0) * price.input * 1.25 +
    (usage.cachedInputTokens || 0) * price.cacheRead + (usage.outputTokens || 0) * price.output) / m +
    (usage.webSearchRequests || 0) * WEB_SEARCH_USD;
}

function childEnv(keys) {
  return Object.fromEntries(keys.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []));
}

/** Spawn with process-group kill on timeout/signal; resolves {code, stdout, stderr}. */
function run(command, args, { input, cwd, env, timeoutMs, onStdout }) {
  return new Promise((accept, reject) => {
    let stdout = "", stderr = "", timedOut = false, force;
    const child = spawn(command, args, { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"] });
    const kill = (signal) => { try { if (child.pid) process.platform === "win32" ? child.kill(signal) : process.kill(-child.pid, signal); } catch { /* exited */ } };
    const stop = () => { kill("SIGTERM"); force ||= setTimeout(() => kill("SIGKILL"), 5000); };
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    const clean = () => { clearTimeout(timer); clearTimeout(force); process.off("SIGINT", stop); process.off("SIGTERM", stop); };
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
    child.stdout.on("data", (chunk) => { stdout = (stdout + chunk).slice(-4_000_000); onStdout?.(chunk); });
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-8000); });
    child.stdin.on("error", () => {});
    child.on("error", (error) => { clean(); reject(error); });
    child.on("close", (code) => { clean(); timedOut ? reject(new Error("llm_timeout")) : accept({ code, stdout, stderr }); });
    child.stdin.end(input);
  });
}

const capacity = (text) => /usage limit|rate.?limit|quota|\b429\b|overloaded/i.test(text);

// ---------------------------------------------------------------- codex

export function codexArgs({ model, effort, runDir, imagePaths }) {
  return ["exec", "--model", model, "--config", `model_reasoning_effort=${JSON.stringify(effort)}`,
    "--config", 'web_search="live"', "--ignore-user-config", "--disable", "shell_tool", "--disable", "unified_exec",
    "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "--cd", runDir,
    "--output-schema", join(runDir, "schema.json"), "--output-last-message", join(runDir, "raw-result.json"),
    ...imagePaths.flatMap((image) => ["--image", image]), "--json", "-"];
}

export function observeToolEvent(event, seen) {
  const item = event?.item;
  if (!item || !["item.started", "item.completed"].includes(event.type)) return;
  const kind = item.type || "", name = String(item.name || item.tool || "");
  if (kind !== "web_search" && !(/tool|function_call/.test(kind) && /web|search/i.test(name))) return;
  if (item.id) seen.add(item.id);
  else if (event.type === "item.completed") seen.add(`completed-without-id-${seen.size}`);
}

/** Expects `schema.json` already written in runDir (the caller persists it for every provider). */
async function runCodex({ prompt, images, runDir, model, effort, timeoutMs }) {
  const started = Date.now(), webToolIds = new Set();
  let buffer = "";
  const { code, stdout, stderr } = await run("codex", codexArgs({ model, effort, runDir, imagePaths: images.map((i) => i.path) }), {
    input: prompt, env: childEnv(["PATH", "HOME", "CODEX_HOME", "LANG", "TMPDIR"]), timeoutMs,
    onStdout: (chunk) => {
      buffer += chunk; const lines = buffer.split("\n"); buffer = lines.pop().slice(-2_000_000);
      for (const line of lines) try { observeToolEvent(JSON.parse(line), webToolIds); } catch { /* partial/unrecognized CLI event */ }
    },
  });
  if (code !== 0) throw new Error(`codex_failed:${code}:${(stderr || stdout).slice(-1500)}`);
  const rows = stdout.split("\n").flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
  const usage = rows.findLast((row) => row.usage)?.usage || null;
  const resultPath = join(runDir, "raw-result.json");
  if ((await stat(resultPath)).size > 2_000_000) throw new Error("result_exceeds_2mb");
  return { output: JSON.parse(await readFile(resultPath, "utf8")), telemetry: {
    durationMs: Date.now() - started, usage, webToolCalls: webToolIds.size, costUsd: null, costBasis: "chatgpt_plan",
    toolCountMethod: "distinct Codex JSON web_search/tool item IDs observed; unsupported event formats may undercount" } };
}

// ---------------------------------------------------------------- claude (Claude Code headless)

export const REVIEW_TOOLS = ["Read", "WebSearch", "WebFetch"];
export function claudeArgs({ model, effort, system, schema, budgetUsd, tools = REVIEW_TOOLS }) {
  return ["-p", "--safe-mode", "--model", model, "--effort", effort,
    "--output-format", "json", "--json-schema", JSON.stringify(schema),
    "--tools", tools.join(","), ...(tools.length ? ["--allowedTools", tools.join(",")] : []),
    "--disallowedTools", BLOCKED_DOMAINS.map((domain) => `WebFetch(domain:${domain})`).join(","),
    "--permission-mode", "dontAsk", "--no-session-persistence", "--system-prompt", system,
    ...(budgetUsd ? ["--max-budget-usd", String(budgetUsd)] : [])];
}

/** Parses `claude -p --output-format json` stdout into output + telemetry. */
export function parseClaudeResult(stdout) {
  const text = stdout.trim();
  let result;
  try { result = JSON.parse(text); }
  catch { result = JSON.parse(text.split("\n").filter(Boolean).at(-1)); }
  if (result.is_error || result.subtype !== "success") {
    const detail = `${result.subtype || "error"}:${String(result.result || result.api_error_status || "").slice(0, 1000)}`;
    throw new Error(capacity(detail) ? `capacity_exhausted:${detail}` : `claude_failed:${detail}`);
  }
  const output = result.structured_output ?? JSON.parse(String(result.result).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  const u = result.usage || {}, models = Object.values(result.modelUsage || {});
  const sum = (key) => models.reduce((total, entry) => total + (Number(entry[key]) || 0), 0);
  const uncached = models.length ? sum("inputTokens") : u.input_tokens || 0;
  const cacheWrite = models.length ? sum("cacheCreationInputTokens") : u.cache_creation_input_tokens || 0;
  const cached = models.length ? sum("cacheReadInputTokens") : u.cache_read_input_tokens || 0;
  return { output, telemetry: {
    durationMs: result.duration_ms ?? null, turns: result.num_turns ?? null, sessionId: result.session_id || null,
    usage: { inputTokens: uncached + cacheWrite + cached, uncachedInputTokens: uncached, cacheWriteTokens: cacheWrite,
      cachedInputTokens: cached, outputTokens: models.length ? sum("outputTokens") : u.output_tokens || 0,
      reasoningTokens: models.length ? sum("thinkingTokens") : u.output_tokens_details?.thinking_tokens || 0,
      webSearchRequests: models.length ? sum("webSearchRequests") : u.server_tool_use?.web_search_requests || 0,
      webFetchRequests: u.server_tool_use?.web_fetch_requests || 0, models: Object.keys(result.modelUsage || {}) },
    webToolCalls: (models.length ? sum("webSearchRequests") : u.server_tool_use?.web_search_requests || 0) + (u.server_tool_use?.web_fetch_requests || 0),
    costUsd: Number.isFinite(result.total_cost_usd) ? result.total_cost_usd : null, costBasis: "claude_code_reported_list_price",
    permissionDenials: (result.permission_denials || []).length,
    toolCountMethod: "Claude Code usage.server_tool_use / modelUsage.webSearchRequests; WebFetch runs client-side and may be uncounted" } };
}

async function runClaude({ prompt, system, schema, runDir, model, effort, timeoutMs, budgetUsd, tools, command = "claude" }) {
  const started = Date.now();
  const { code, stdout, stderr } = await run(command, claudeArgs({ model, effort, system, schema, budgetUsd, tools }), {
    input: prompt, cwd: runDir, timeoutMs,
    // Explicit allowlist: no API key or parent-session variables leak into the child.
    env: { ...childEnv(["PATH", "HOME", "LANG", "TMPDIR", "XDG_CONFIG_HOME", "CLAUDE_CONFIG_DIR"]), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
  });
  if (!stdout.trim()) throw new Error(`claude_failed:${code}:${(capacity(stderr) ? "capacity_exhausted " : "") + stderr.slice(-1500)}`);
  const parsed = parseClaudeResult(stdout);
  parsed.telemetry.durationMs ??= Date.now() - started;
  return parsed;
}

// ---------------------------------------------------------------- anthropic-api (Messages API)

const DYNAMIC_WEB_TOOLS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-5", "claude-sonnet-5"]);
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
export const ANTHROPIC_VERSION = "2026-10-21";

export function messagesRequest({ model, effort, system, prompt, schema, images, maxUses }) {
  const dynamic = DYNAMIC_WEB_TOOLS.has(model);
  return {
    model, max_tokens: 32000, stream: true, system,
    output_config: { effort, format: { type: "json_schema", schema } },
    tools: !maxUses ? [] : [
      { type: dynamic ? "web_search_20260209" : "web_search_20250305", name: "web_search", max_uses: maxUses, blocked_domains: BLOCKED_DOMAINS },
      { type: dynamic ? "web_fetch_20260209" : "web_fetch_20250910", name: "web_fetch", max_uses: maxUses, blocked_domains: BLOCKED_DOMAINS },
    ],
    ...(FALLBACK_MODELS.has(model) ? { fallbacks: "default" } : {}),
    messages: [{ role: "user", content: [
      ...images.map((image) => ({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } })),
      { type: "text", text: prompt },
    ] }],
  };
}

/** Rebuilds the final Message from a Messages API SSE body (content blocks, stop reason, usage). */
export async function readMessageStream(body) {
  const decoder = new TextDecoder(), blocks = [], partialJson = new Map();
  let buffer = "", message = null;
  const handle = (event) => {
    if (event.type === "message_start") message = { ...event.message, content: [] };
    else if (event.type === "content_block_start") blocks[event.index] = structuredClone(event.content_block);
    else if (event.type === "content_block_delta") {
      const block = blocks[event.index], d = event.delta;
      if (d.type === "text_delta") block.text = (block.text || "") + d.text;
      else if (d.type === "thinking_delta") block.thinking = (block.thinking || "") + d.thinking;
      else if (d.type === "signature_delta") block.signature = d.signature;
      else if (d.type === "input_json_delta") partialJson.set(event.index, (partialJson.get(event.index) || "") + d.partial_json);
      else if (d.type === "citations_delta") (block.citations ||= []).push(d.citation);
    } else if (event.type === "content_block_stop" && partialJson.has(event.index)) {
      const raw = partialJson.get(event.index); partialJson.delete(event.index);
      blocks[event.index].input = raw ? JSON.parse(raw) : {};
    } else if (event.type === "message_delta") {
      Object.assign(message, event.delta);
      message.usage = { ...message.usage, ...event.usage };
    } else if (event.type === "error") throw Object.assign(new Error(`anthropic_stream_error:${event.error?.type}:${event.error?.message}`), { type: event.error?.type });
  };
  const consume = (chunk) => {
    buffer += chunk;
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const frame = buffer.slice(0, cut); buffer = buffer.slice(cut + 2);
      const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      if (data) handle(JSON.parse(data));
    }
  };
  for await (const chunk of body) consume(typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true }));
  consume(decoder.decode() + "\n\n");
  if (!message) throw new Error("anthropic_stream_without_message");
  message.content = blocks.filter(Boolean);
  return message;
}

function addUsage(total, usage = {}) {
  const uncached = usage.input_tokens || 0, write = usage.cache_creation_input_tokens || 0, read = usage.cache_read_input_tokens || 0;
  total.uncachedInputTokens += uncached; total.cacheWriteTokens += write; total.cachedInputTokens += read;
  total.inputTokens += uncached + write + read; total.outputTokens += usage.output_tokens || 0;
  total.webSearchRequests += usage.server_tool_use?.web_search_requests || 0;
  total.webFetchRequests += usage.server_tool_use?.web_fetch_requests || 0;
  return total;
}

export async function runAnthropicApi({ prompt, system, schema, images = [], model, effort, timeoutMs, maxUses = 20, tools,
  maxContinuations = 6, apiKey = process.env.ANTHROPIC_API_KEY, fetchImpl = globalThis.fetch,
  baseUrl = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com" }) {
  if (!apiKey) throw new Error("anthropic_api_key_missing: set ANTHROPIC_API_KEY");
  const started = Date.now(), deadline = started + timeoutMs;
  const encoded = await Promise.all(images.map(async (image) => ({
    mediaType: image.mediaType || (image.path.endsWith(".png") ? "image/png" : image.path.endsWith(".jpg") ? "image/jpeg" : "image/webp"),
    data: (await readFile(image.path)).toString("base64") })));
  const request = messagesRequest({ model, effort, system, prompt, schema, images: encoded, maxUses: tools && !tools.length ? 0 : maxUses });
  const usage = { inputTokens: 0, uncachedInputTokens: 0, cacheWriteTokens: 0, cachedInputTokens: 0, outputTokens: 0,
    reasoningTokens: null, webSearchRequests: 0, webFetchRequests: 0 };
  const headers = { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION,
    ...(request.fallbacks ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}) };
  let message, requests = 0;
  for (let turn = 0; ; turn++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("llm_timeout");
    requests++;
    const response = await fetchImpl(`${baseUrl}/v1/messages`, { method: "POST", headers, body: JSON.stringify(request),
      signal: AbortSignal.timeout(remaining) }).catch((error) => {
      throw new Error(error.name === "TimeoutError" ? "llm_timeout" : `anthropic_network_error:${error.message}`);
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 1500);
      throw new Error(`${response.status === 429 || response.status === 529 ? "capacity_exhausted" : "anthropic_api_error"}:${response.status}:${detail}`);
    }
    message = await readMessageStream(response.body);
    addUsage(usage, message.usage);
    if (message.stop_reason !== "pause_turn") break;
    if (turn >= maxContinuations) throw new Error("anthropic_pause_turn_limit");
    // Server tool loop paused: resend with the partial assistant turn; the API resumes it.
    request.messages = [request.messages[0], { role: "assistant", content: message.content }];
  }
  if (message.stop_reason === "refusal") throw new Error(`llm_refusal:${message.stop_details?.category || "unknown"}`);
  if (message.stop_reason === "max_tokens") throw new Error("llm_max_tokens");
  const text = message.content.filter((block) => block.type === "text").map((block) => block.text).join("").trim();
  let output;
  try { output = JSON.parse(text); } catch { throw new Error("llm_output_not_json"); }
  const webToolCalls = message.content.filter((block) => block.type === "server_tool_use").length;
  return { output, telemetry: { durationMs: Date.now() - started, requests, servedModel: message.model || model, usage,
    webToolCalls: Math.max(webToolCalls, usage.webSearchRequests + usage.webFetchRequests),
    costUsd: estimateCost(model, usage), costBasis: "estimated_list_price",
    toolCountMethod: "Messages API usage.server_tool_use (search+fetch)" } };
}

// ---------------------------------------------------------------- dispatcher

/** images: [{ path: absolute file path, label: data-dir-relative path for citations }].
 * tools: [] runs without web/file tools (e.g. text rewriting); default is the review tool set. */
export async function executeReview(provider, options) {
  if (provider === "codex") return runCodex(options);
  if (provider === "auto") {
    try { return { ...(await runCodex(options)), provider: "codex_cli", model: options.model }; }
    catch (error) {
      // Only quota/availability falls back; a rejected schema or a bad prompt is a real error.
      if (!capacity(error.message || "") && error.code !== "ENOENT") throw error;
      const fallback = { ...options, model: options.fallbackModel || resolveFallbackModel() };
      return { ...(await runClaude(fallback)), provider: "claude_code", model: fallback.model,
        fallbackFrom: "codex_cli", fallbackReason: error.message };
    }
  }
  if (provider === "claude") return { ...(await runClaude(options)), provider: "claude_code", model: options.model };
  if (provider === "anthropic-api") return { ...(await runAnthropicApi(options)), provider: "anthropic_api", model: options.model };
  throw new Error(`invalid_provider:${provider}`);
}
