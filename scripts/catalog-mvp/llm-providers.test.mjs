import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeArgs, parseClaudeResult, providerConfig, resolveFallbackModel, resolveModel, runAnthropicApi, messagesRequest,
  readMessageStream, estimateCost, BLOCKED_DOMAINS } from "./llm-providers.mjs";
import { normalizeResult, reviewPrompt } from "./review-llm.mjs";
import { reviewFingerprint } from "./review.mjs";

const schema = { type: "object", additionalProperties: false, properties: { ok: { type: "boolean" } }, required: ["ok"] };
const sse = (events) => new Response(new ReadableStream({ start(controller) {
  const text = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
  const encoder = new TextEncoder();
  for (let i = 0; i < text.length; i += 37) controller.enqueue(encoder.encode(text.slice(i, i + 37)));
  controller.close();
} }), { status: 200, headers: { "content-type": "text/event-stream" } });
const message = (content, stopReason, usage = {}) => [
  { type: "message_start", message: { id: "msg", model: "claude-sonnet-5-6", role: "assistant", content: [], usage: { input_tokens: 100, cache_read_input_tokens: 900, cache_creation_input_tokens: 0, output_tokens: 1 } } },
  ...content.flatMap((block, index) => block.type === "text"
    ? [{ type: "content_block_start", index, content_block: { type: "text", text: "" } },
      ...block.text.match(/.{1,5}/gs).map((part) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text: part } })),
      { type: "content_block_stop", index }]
    : block.type === "server_tool_use"
      ? [{ type: "content_block_start", index, content_block: { type: "server_tool_use", id: block.id, name: block.name, input: {} } },
        { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input).slice(0, 6) } },
        { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input).slice(6) } },
        { type: "content_block_stop", index }]
      : [{ type: "content_block_start", index, content_block: block }, { type: "content_block_stop", index }]),
  { type: "message_delta", delta: { stop_reason: stopReason }, usage: { output_tokens: 50, server_tool_use: { web_search_requests: 1 }, ...usage } },
  { type: "message_stop" },
];

test("provider config resolves aliases and defaults; Codex is first-class", () => {
  assert.equal(resolveModel("anthropic-api", "haiku"), "claude-haiku-5-5");
  assert.equal(resolveModel("claude", undefined), "claude-opus-5-6");
  assert.equal(resolveModel("codex", undefined), "gpt-6-luna");
  assert.equal(resolveModel("auto", undefined), "gpt-6-luna");
  assert.equal(resolveModel("claude", "fable"), "claude-fable-5-2");
  assert.throws(() => resolveModel("codex", "sonnet"), /model_provider_mismatch/);
  assert.throws(() => resolveModel("claude", "gpt-6-luna"), /model_provider_mismatch/);
  assert.equal(resolveModel("auto", "sonnet"), "gpt-6-luna");
  assert.equal(resolveFallbackModel("sonnet", undefined), "claude-sonnet-5-6");
  assert.equal(resolveFallbackModel(undefined, undefined), "claude-fable-5-2");
  assert.equal(resolveFallbackModel("gpt-6-luna", "opus"), "claude-opus-5-6");
  assert.deepEqual(providerConfig({ provider: "auto" }),
    { provider: "codex_cli", providerOption: "auto", model: "gpt-6-luna", effort: "high", fallbackModel: "claude-fable-5-2", paidApi: false });
  assert.equal(providerConfig({ provider: "codex" }).paidApi, false);
  assert.deepEqual(providerConfig({ provider: "anthropic-api", model: "sonnet", effort: "medium" }),
    { provider: "anthropic_api", providerOption: "anthropic-api", model: "claude-sonnet-5-6", effort: "medium", paidApi: true });
  assert.throws(() => providerConfig({ provider: "openai" }), /invalid_provider/);
  assert.throws(() => providerConfig({ provider: "claude", effort: "extreme" }), /invalid_effort/);
});

test("claude headless args restrict tools, block IGDB/RAWG fetches and never persist sessions", () => {
  const args = claudeArgs({ model: "claude-sonnet-5-6", effort: "high", system: "sys", schema, budgetUsd: 2 });
  const after = (flag) => args[args.indexOf(flag) + 1];
  assert.equal(after("--model"), "claude-sonnet-5-6");
  assert.equal(after("--tools"), "Read,WebSearch,WebFetch");
  assert.equal(after("--permission-mode"), "dontAsk");
  assert.equal(after("--output-format"), "json");
  assert.deepEqual(JSON.parse(after("--json-schema")), schema);
  assert.match(after("--disallowedTools"), /WebFetch\(domain:igdb\.com\)/);
  assert.ok(args.includes("--no-session-persistence") && args.includes("--safe-mode"));
  assert.equal(after("--max-budget-usd"), "2");
  assert.ok(!args.includes("Bash") && !args.join(" ").includes("Edit"));
});

test("claude JSON result yields structured output and normalized telemetry; errors are explicit", () => {
  const stdout = JSON.stringify({ type: "result", subtype: "success", is_error: false, num_turns: 7, duration_ms: 1234,
    structured_output: { ok: true }, result: "{\"ok\":true}", total_cost_usd: 0.42,
    usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 50, server_tool_use: { web_search_requests: 3, web_fetch_requests: 2 } },
    modelUsage: { "claude-sonnet-5-6": { inputTokens: 10, outputTokens: 50, cacheReadInputTokens: 1000, cacheCreationInputTokens: 100, webSearchRequests: 3, thinkingTokens: 20 },
      "claude-haiku-5-5": { inputTokens: 5, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0 } } });
  const { output, telemetry } = parseClaudeResult(`noise\n${stdout}\n`);
  assert.deepEqual(output, { ok: true });
  assert.equal(telemetry.usage.inputTokens, 1115);
  assert.equal(telemetry.usage.cachedInputTokens, 1000);
  assert.equal(telemetry.usage.outputTokens, 55);
  assert.equal(telemetry.webToolCalls, 5);
  assert.equal(telemetry.costUsd, 0.42);
  assert.equal(telemetry.turns, 7);
  assert.deepEqual(parseClaudeResult(JSON.stringify({ subtype: "success", result: "```json\n{\"ok\":false}\n```", usage: {} })).output, { ok: false });
  assert.throws(() => parseClaudeResult(JSON.stringify({ subtype: "error_max_budget_usd", is_error: true, result: "" })), /claude_failed:error_max_budget_usd/);
  assert.throws(() => parseClaudeResult(JSON.stringify({ subtype: "success", is_error: true, result: "Claude usage limit reached" })), /capacity_exhausted/);
});

test("Messages API request: vision, JSON schema, effort, server web tools with IGDB/RAWG blocked", () => {
  const body = messagesRequest({ model: "claude-sonnet-5-6", effort: "high", system: "s", prompt: "p", schema,
    images: [{ mediaType: "image/webp", data: "AAAA" }], maxUses: 9 });
  assert.equal(body.stream, true);
  assert.deepEqual(body.output_config, { effort: "high", format: { type: "json_schema", schema } });
  assert.deepEqual(body.tools.map((t) => t.type), ["web_search_20260209", "web_fetch_20260209"]);
  assert.deepEqual(body.tools[0].blocked_domains, BLOCKED_DOMAINS);
  assert.equal(body.tools[1].max_uses, 9);
  assert.equal(body.fallbacks, "default");
  assert.equal(body.messages[0].content[0].type, "image");
  assert.equal(body.messages[0].content.at(-1).text, "p");
  assert.ok(!("temperature" in body));
  const opus = messagesRequest({ model: resolveModel("anthropic-api", undefined), effort: "high", system: "s", prompt: "p", schema, images: [], maxUses: 1 });
  assert.deepEqual(opus.tools.map((t) => t.type), ["web_search_20260209", "web_fetch_20260209"]);
  assert.equal(opus.fallbacks, "default");
  const haiku = messagesRequest({ model: "claude-haiku-5-5", effort: "medium", system: "s", prompt: "p", schema, images: [], maxUses: 1 });
  assert.deepEqual(haiku.tools.map((t) => t.type), ["web_search_20250305", "web_fetch_20250910"]);
  assert.equal(haiku.fallbacks, undefined);
});

test("estimated cost follows the official list price of each default model", () => {
  const usage = { uncachedInputTokens: 1_000_000, cacheWriteTokens: 1_000_000, cachedInputTokens: 1_000_000, outputTokens: 1_000_000 };
  assert.ok(Math.abs(estimateCost(resolveModel("anthropic-api", "opus"), usage) - (4 + 5 + 0.2 + 20)) < 1e-9);
  assert.ok(Math.abs(estimateCost(resolveModel("anthropic-api", "sonnet"), usage) - (2 + 2.5 + 0.1 + 10)) < 1e-9);
  assert.equal(estimateCost("claude-unknown", usage), null);
});

test("anthropic-api provider streams, resumes pause_turn and reports usage/cost (mocked fetch)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "anthropic-provider-"));
  try {
    await writeFile(join(dir, "sheet.webp"), Buffer.from("fake-image"));
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return calls.length === 1
        ? sse(message([{ type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: "Portal 2 trailer" } }], "pause_turn"))
        : sse(message([{ type: "text", text: JSON.stringify({ ok: true }) }], "end_turn", { server_tool_use: { web_search_requests: 0 } }));
    };
    const result = await runAnthropicApi({ prompt: "review", system: "sys", schema, images: [{ path: join(dir, "sheet.webp") }],
      model: "claude-sonnet-5-6", effort: "high", timeoutMs: 10_000, apiKey: "test-key", fetchImpl, baseUrl: "https://api.test" });
    assert.deepEqual(result.output, { ok: true });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://api.test/v1/messages");
    assert.equal(calls[0].init.headers["x-api-key"], "test-key");
    assert.equal(calls[0].init.headers["anthropic-version"], "2026-10-21");
    assert.equal(calls[0].body.messages[0].content[0].source.data, Buffer.from("fake-image").toString("base64"));
    assert.equal(calls[0].body.messages[0].content[0].source.media_type, "image/webp");
    assert.equal(calls[1].body.messages.length, 2);
    assert.deepEqual(calls[1].body.messages[1].content[0].input, { query: "Portal 2 trailer" });
    assert.equal(result.telemetry.requests, 2);
    assert.equal(result.telemetry.usage.inputTokens, 2000);
    assert.equal(result.telemetry.usage.cachedInputTokens, 1800);
    assert.equal(result.telemetry.usage.outputTokens, 100);
    assert.equal(result.telemetry.usage.webSearchRequests, 1);
    assert.ok(Math.abs(result.telemetry.costUsd - estimateCost("claude-sonnet-5-6", result.telemetry.usage)) < 1e-12);
    assert.ok(result.telemetry.costUsd > 0.01 && result.telemetry.costUsd < 0.02);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("anthropic-api provider fails explicitly: missing key, HTTP errors, refusals, non-JSON", async () => {
  const base = { prompt: "p", system: "s", schema, images: [], model: "claude-opus-5-6", effort: "high", timeoutMs: 5000, baseUrl: "https://api.test" };
  await assert.rejects(runAnthropicApi({ ...base, apiKey: "" }), /anthropic_api_key_missing/);
  await assert.rejects(runAnthropicApi({ ...base, apiKey: "k", fetchImpl: async () => new Response("{\"error\":{}}", { status: 429 }) }), /capacity_exhausted:429/);
  await assert.rejects(runAnthropicApi({ ...base, apiKey: "k", fetchImpl: async () => new Response("bad", { status: 400 }) }), /anthropic_api_error:400/);
  await assert.rejects(runAnthropicApi({ ...base, apiKey: "k", fetchImpl: async () => sse(message([], "refusal")) }), /llm_refusal/);
  await assert.rejects(runAnthropicApi({ ...base, apiKey: "k", fetchImpl: async () => sse(message([{ type: "text", text: "not json" }], "end_turn")) }), /llm_output_not_json/);
  await assert.rejects(readMessageStream(sse([{ type: "error", error: { type: "overloaded_error", message: "busy" } }]).body), /overloaded_error/);
});

test("provider output is attributed to the real execution and cites contact sheets by relative path", () => {
  const game = { id: "a0000000-0000-4000-8000-000000000001", qid: "Q1", title: "Game", platforms: ["PC"], provenance: {} };
  const dir = "/data/.local/catalog-mvp";
  const raw = { schema: 1, decisions: [{ gameId: game.id, fingerprint: reviewFingerprint(game), status: "dismissed", note: "ok", visualInspected: true,
    evidence: [{ kind: "visual", source: `${dir}/review/runs/1-x/contact-sheets/covers-001.webp`, note: "cover matches" }],
    proposals: { cover: null, gallery: null, trailer: null, galleryMode: "append" } }] };
  const result = normalizeResult(raw, [game], { id: "exec", provider: "claude_code", model: "claude-sonnet-5-6", effort: "high" }, { dir });
  assert.equal(result.decisions[0].reviewer.name, "Claude Code");
  assert.equal(result.decisions[0].evidence[0].source, "review/runs/1-x/contact-sheets/covers-001.webp");
  const prompt = reviewPrompt({ schema: 1, games: [{ id: game.id }] }, [{ path: "/abs/sheet.webp", label: "review/runs/1-x/contact-sheets/covers-001.webp" }], { readPaths: ["/abs/sheet.webp"] });
  assert.match(prompt, /Revise TODOS os 1 jogos/);
  assert.match(prompt, /ferramenta Read/);
  assert.match(prompt, /"attachedImages":\["review\/runs\/1-x\/contact-sheets\/covers-001.webp"\]/);
});
