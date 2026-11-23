// Revalidate an existing CLI result after a validator fix; never reruns the LLM.
import { readFile, writeFile, realpath } from "node:fs/promises";
import { resolve, join, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { normalizeResult } from "./review-llm.mjs";
import { reviewFingerprint } from "./review.mjs";
import { REVIEWER_NAMES } from "./llm-providers.mjs";
import { toStoredPath } from "./paths.mjs";

const { values } = parseArgs({ options: {
  dir: { type: "string", default: ".local/catalog-mvp" },
  run: { type: "string" }, execute: { type: "boolean", default: false },
} });
if (!values.run) throw Error("--run required");
const dir = await realpath(resolve(values.dir)), runs = await realpath(join(dir, "review/runs"));
const run = await realpath(resolve(values.run));
if (!run.startsWith(runs + sep)) throw Error("run_must_belong_to_catalog");
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const execution = await json(join(run, "execution.json")), raw = await json(join(run, "raw-result.json"));
if (!REVIEWER_NAMES[execution.provider] || !execution.id || !execution.model || !execution.effort || !execution.startedAt)
  throw Error("existing_cli_execution_required");
const catalog = await json(join(dir, "catalog.json"));
const manifest = await json(join(run, "contact-sheets/manifest.json"));
const original = manifest.sheets.flatMap((sheet) => sheet.games);
if (original.length !== execution.games || new Set(original.map((g) => g.id)).size !== original.length)
  throw Error("original_batch_identity_required");
const byId = new Map(catalog.games.map((g) => [g.id, g]));
const games = original.map((item) => {
  const game = byId.get(item.id);
  if (!game || reviewFingerprint(game) !== item.fingerprint) throw Error(`stale_batch:${item.id}`);
  return game;
});
const recoveredAt = new Date().toISOString();
const payload = normalizeResult(raw, games, { ...execution, status: "revalidated", originalStatus: execution.status, revalidatedAt: recoveredAt }, { quarantineInvalidCandidates: true, dir });
payload.recovery = { from: toStoredPath(run, dir), at: recoveredAt, newLlmCall: false, originalError: execution.error || null };
if (values.execute && payload.decisions.length) {
  const path = join(dir, "review", `decisions-${Date.now()}-recovered-${randomUUID()}.json`);
  await writeFile(path, JSON.stringify(payload, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ path, recovered: payload.decisions.length, rejectedDecisions: payload.rejectedDecisions, applied: 0, newLlmCalls: 0 }));
} else console.log(JSON.stringify({ dryRun: !values.execute, valid: payload.decisions.length, rejectedDecisions: payload.rejectedDecisions, newLlmCalls: 0 }));
