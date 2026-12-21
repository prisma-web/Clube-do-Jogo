import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { apiRoutes } from "../../packages/data/src/api-contracts.ts";
import { accessToken, createAccount, rpc, supabaseKeys } from "../lib/accounts.mjs";
import { currentLab, webUrl } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { typecheckResponses } from "./typecheck.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const keys = supabaseKeys(lab);
const dir = join(evidence, "contract");
mkdirSync(dir, { recursive: true });
const cases = [];
const problems = [];

async function request(name, key, { args = [], token, body, expect }) {
  const route = apiRoutes[key];
  const path = typeof route.path === "function" ? route.path(...args) : route.path;
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${webUrl(lab)}${path}`, {
    method: route.method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const parsed = await response.json();
  const item = { name, key, method: route.method, path, status: response.status, expected: expect, body: parsed };
  cases.push(item);
  writeFileSync(join(dir, `${String(cases.length).padStart(2, "0")}-${name}.json`), JSON.stringify(item, null, 2) + "\n");
  console.log(`${route.method} ${path} -> ${response.status} (expected ${expect})`);
  if (response.status !== expect) throw Error(`${name}: ${route.method} ${path} answered ${response.status}, expected ${expect}: ${JSON.stringify(parsed)}`);
  return parsed;
}

const owner = await createAccount(keys, runId, "contrato-dona");
const guest = await createAccount(keys, runId, "contrato-convidado");
const ownerToken = await accessToken(keys, owner.email);
const guestToken = await accessToken(keys, guest.email);
const clubName = `Contrato ${runId}`;
const club = await rpc(keys, ownerToken, "create_club", { club_name: clubName, club_slug: `contrato-${runId}` });

await request("health", "health", { expect: 200 });
const ready = await request("healthReady", "healthReady", { expect: 200 });
if (ready.status !== "ready") problems.push(`health/ready answered ${ready.status}`);
await request("inviteCreateSignedOut", "clubInviteCreate", { args: [club.id], body: {}, expect: 401 });
const created = await request("inviteCreate", "clubInviteCreate", { args: [club.id], token: ownerToken, body: {}, expect: 200 });
const token = /\/convite\/([A-Za-z0-9_-]{43})$/.exec(created.url)?.[1];
if (!token) throw Error(`created invite URL has no token: ${created.url}`);
const preview = await request("invitePreview", "invitePreview", { args: [token], token: guestToken, expect: 200 });
if (preview.club?.name !== clubName) problems.push(`preview names ${preview.club?.name}, expected ${clubName}`);
if (preview.memberCount !== 1) problems.push(`preview counts ${preview.memberCount} members, expected 1`);
await request("invitePreviewMalformed", "invitePreview", { args: ["not-a-token"], expect: 404 });
const accepted = await request("inviteAccept", "inviteAccept", { args: [token], token: guestToken, expect: 200 });
if (accepted.slug !== club.slug) problems.push(`accept returned slug ${accepted.slug}, expected ${club.slug}`);
await request("invitePreviewUsed", "invitePreview", { args: [token], token: guestToken, expect: 404 });

const typed = typecheckResponses(join(dir, "typecheck"), cases);
console.log(typed.output.trim() || "tsc: every response matches its entry in packages/data/src/api-contracts.ts");
if (!typed.ok) problems.push(`responses that do not match their contract entry: ${typed.failing.join(", ") || "see tsc output"}`);
writeFileSync(
  join(dir, "summary.json"),
  JSON.stringify({ cases: cases.map(({ name, key, method, path, status }) => ({ name, key, method, path, status })), typecheck: typed.ok, problems }, null, 2) + "\n",
);
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`${cases.length} requests matched their contract entries`);
