import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { createClient } from "@supabase/supabase-js";
import type { Database, DatabasePort } from "@clube-do-jogo/data";
import { cfBackend } from "./cf-backend";

export type RateLimitBucket = "catalog" | "invite" | "checkout" | "push" | "notes";
export type ApiGateLimit = RateLimitBucket | "instance";
export type ApiGateResult = "ok" | "unauthenticated" | "unassured" | "limited";

const instanceLimitedRead =
  /^\/api\/(?:discover|explore(?:\/(?:lists|people))?|search(?:\/all)?|lists\/[^/]+|profiles\/[^/]+(?:\/(?:diary|people))?|platforms\/search|games\/[^/]+(?:\/(?:reviews|lists))?|goty\/search-games|catalog\/requests|catalog\/games\/[^/]+)$/i;

export function apiGateLimit(method: string, path: string): ApiGateLimit {
  if ((method === "GET" || method === "HEAD") && instanceLimitedRead.test(path)) return "instance";
  if (path.includes("billing")) return "checkout";
  if (path.startsWith("/api/media/") || /^\/api\/clubs\/[^/]+\/picture$/.test(path)) return "notes";
  if (path.includes("invites")) return "invite";
  if (path.includes("push")) return "push";
  return "catalog";
}

export const INSTANCE_READ_LIMIT = 60;
const INSTANCE_VISITOR_LIMIT = 600;
const INSTANCE_WINDOW_MS = 60_000;
const INSTANCE_ACTORS = 10_000;
type ReadTimes = Map<string, number[]>;
const memberReads: ReadTimes = new Map();
const visitorReads: ReadTimes = new Map();

function recentReads(reads: ReadTimes, actor: string, now: number): number[] {
  return (reads.get(actor) ?? []).filter((at) => now - at < INSTANCE_WINDOW_MS);
}

function allowInstanceRead(reads: ReadTimes, actor: string, limit = INSTANCE_READ_LIMIT): boolean {
  const now = Date.now();
  const recent = recentReads(reads, actor, now);
  const allowed = recent.length < limit;
  if (allowed) recent.push(now);
  reads.delete(actor);
  reads.set(actor, recent);
  if (reads.size > INSTANCE_ACTORS) reads.delete(reads.keys().next().value as string);
  return allowed;
}

const gateResults = new Set<string>(["ok", "unauthenticated", "unassured", "limited"]);

export async function apiGate(
  db: DatabasePort,
  limit: ApiGateLimit | null,
  actor: string,
): Promise<ApiGateResult> {
  const result = await databaseGate(db, limit === "instance" ? null : limit);
  if (result === "ok" && limit === "instance" && !allowInstanceRead(memberReads, actor)) return "limited";
  return result;
}

async function databaseGate(
  db: DatabasePort,
  bucket: RateLimitBucket | null,
): Promise<ApiGateResult> {
  const { data, error } = await db.rpc("api_gate", rpcArgsWithNulls<"api_gate">({ bucket_name: bucket }));
  if (!error && typeof data === "string" && gateResults.has(data))
    return data as ApiGateResult;
  if (error?.code === "PGRST202") {
    const { data: assured, error: sessionError } =
      await db.rpc("session_assured");
    if (sessionError || assured !== true) return "unassured";
    if (bucket && !(await rateLimit(db, bucket))) return "limited";
    return "ok";
  }
  return "unassured";
}

export async function rateLimit(db: DatabasePort, bucket: RateLimitBucket) {
  const { data, error } = await db.rpc("consume_request_limit", {
    bucket_name: bucket,
  });
  return !error && data === true;
}

export type AnonymousGateResult = "ok" | "limited" | "unavailable";

export function clientAddress(headers: Headers) {
  const raw =
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "";
  return limitAddress(raw);
}

export function limitAddress(raw: string) {
  const address = raw.replace(/^\[|\](?::\d+)?$/g, "").replace(/%.*$/, "").toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
  if (mapped) return mapped[1];
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) return address;
  if (!/^[0-9a-f:]+$/.test(address) || !address.includes(":")) return "unknown";
  const halves = address.split("::");
  if (halves.length > 2) return "unknown";
  const [head, tail = ""] = halves;
  const left = head ? head.split(":") : [];
  const right = address.includes("::") && tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (!address.includes("::") && missing !== 0)) return "unknown";
  if ([...left, ...right].some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return "unknown";
  const groups = [...left, ...Array(missing).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

const encoder = new TextEncoder();
let hmacKey: { secret: string; key: Promise<CryptoKey> } | null = null;

export async function anonymousClientKey(address: string, secret: string) {
  if (hmacKey?.secret !== secret)
    hmacKey = {
      secret,
      key: crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    };
  const signature = await crypto.subtle.sign("HMAC", await hmacKey.key, encoder.encode(`anonymous-limit:${address}`));
  return Array.from(new Uint8Array(signature).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

let serviceClient: { url: string; key: string; client: DatabasePort } | null = null;

function supabaseService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (serviceClient?.url !== url || serviceClient.key !== key)
    serviceClient = { url, key, client: createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
  return serviceClient;
}

async function supabaseVisitorGate(address: string): Promise<AnonymousGateResult> {
  const service = supabaseService();
  if (!service) return "unavailable";
  try {
    const { data, error } = await service.client.rpc("consume_anonymous_request_limit", {
      client_key: await anonymousClientKey(address, service.key),
      bucket_name: "catalog",
    });
    if (error || typeof data !== "boolean") return "unavailable";
    return data ? "ok" : "limited";
  } catch {
    return "unavailable";
  }
}

const SENDABLE_SECRET = /^[\x21-\x7e]+$/;
const VISITOR_LIMIT_TIMEOUT_MS = 3_000;
const WORKER_PAUSE_MS = 30_000;
const instanceSecret = crypto.randomUUID();
const EVERY_VISITOR = "everyone";
const verdicts = new Map<unknown, AnonymousGateResult>([
  ["ok", "ok"],
  ["client", "limited"],
  ["everyone", "limited"],
]);
const visitorRefusals = new Map<string, number>();
let workerDaySpentUntil = 0;
let workerPausedUntil = 0;
const loggedLimitFailures = new Set<string>();

function refusedVisitor(key: string): boolean {
  if ((visitorRefusals.get(key) ?? 0) > Date.now()) return true;
  visitorRefusals.delete(key);
  return false;
}

function rememberRefusal(key: string, until: number) {
  visitorRefusals.set(key, until);
  if (visitorRefusals.size > INSTANCE_ACTORS) visitorRefusals.delete(visitorRefusals.keys().next().value as string);
}

function logLimitOnce(message: string) {
  if (!loggedLimitFailures.has(message)) console.error(message);
  loggedLimitFailures.add(message);
}

function instanceVisitorGate(key: string): AnonymousGateResult {
  if (recentReads(visitorReads, EVERY_VISITOR, Date.now()).length >= INSTANCE_VISITOR_LIMIT) return "limited";
  return allowInstanceRead(visitorReads, key) && allowInstanceRead(visitorReads, EVERY_VISITOR, INSTANCE_VISITOR_LIMIT) ? "ok" : "limited";
}

function logCountedHere(failure: string) {
  logLimitOnce(`${failure} Each server counts visitors in memory meanwhile.`);
}

async function workerVerdict(apiUrl: string, secret: string, key: string): Promise<AnonymousGateResult | null> {
  if (workerPausedUntil) workerPausedUntil = Date.now() + WORKER_PAUSE_MS;
  const response = await fetch(`${apiUrl}/v1/limits/visitor`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ key }),
    signal: AbortSignal.timeout(VISITOR_LIMIT_TIMEOUT_MS),
  }).catch(() => null);
  if (!response) {
    workerPausedUntil = Date.now() + WORKER_PAUSE_MS;
    logCountedHere("The cf-api Worker did not answer the visitor limit (no answer).");
    return null;
  }
  const answer = (await response.json().catch(() => null)) as { verdict?: unknown; retryAfterSeconds?: unknown; error?: unknown } | null;
  const opensAt = Date.now() + Number(answer?.retryAfterSeconds ?? 0) * 1000;
  if (response.ok && answer?.verdict === "day") {
    workerDaySpentUntil = opensAt;
    logLimitOnce("Visitors used their daily calls to the cf-api Worker. Each server counts them in memory until 00:00 UTC.");
    return null;
  }
  const result = response.ok ? verdicts.get(answer?.verdict) : undefined;
  if (!result) {
    const reason = typeof answer?.error === "string" ? answer.error : `HTTP ${response.status}`;
    workerPausedUntil = Date.now() + WORKER_PAUSE_MS;
    logCountedHere(`The cf-api Worker refused the visitor limit (${reason}). Check VISITOR_LIMIT_SECRET here and in the Worker.`);
    return null;
  }
  workerPausedUntil = 0;
  loggedLimitFailures.clear();
  if (result === "limited") rememberRefusal(answer?.verdict === "client" ? key : EVERY_VISITOR, opensAt);
  return result;
}

export type RunAfterAnswer = (work: Promise<unknown>) => void;

async function workerVisitorGate(apiUrl: string, address: string, runAfterAnswer?: RunAfterAnswer): Promise<AnonymousGateResult> {
  const secret = process.env.VISITOR_LIMIT_SECRET;
  if (!secret || !SENDABLE_SECRET.test(secret)) {
    logCountedHere(`VISITOR_LIMIT_SECRET is ${secret ? "not a value a header can carry" : "not set"}.`);
    return instanceVisitorGate(await anonymousClientKey(address, instanceSecret));
  }
  const key = await anonymousClientKey(address, secret);
  if (workerDaySpentUntil > Date.now()) return instanceVisitorGate(key);
  if (refusedVisitor(EVERY_VISITOR) || refusedVisitor(key)) return "limited";
  if (workerPausedUntil > Date.now()) return instanceVisitorGate(key);
  if (!runAfterAnswer) return (await workerVerdict(apiUrl, secret, key)) ?? instanceVisitorGate(key);
  const counted = instanceVisitorGate(key);
  if (counted === "ok") runAfterAnswer(workerVerdict(apiUrl, secret, key));
  return counted;
}

export async function anonymousGate(headers: Headers, runAfterAnswer?: RunAfterAnswer): Promise<AnonymousGateResult> {
  const address = clientAddress(headers);
  return cfBackend ? workerVisitorGate(cfBackend.apiUrl, address, runAfterAnswer) : supabaseVisitorGate(address);
}
