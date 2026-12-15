import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { createClient } from "@supabase/supabase-js";
import type { Database, DatabasePort } from "@clube-do-jogo/data";
import { cfBackend } from "./cf-backend";
import { serviceDatabase, type ServiceDatabase } from "./neon-server";

export type RateLimitBucket = "catalog" | "invite" | "checkout" | "push" | "notes";
export type ApiGateLimit = RateLimitBucket | "instance";
export type ApiGateResult = "ok" | "unauthenticated" | "unassured" | "limited";

const instanceLimitedRead =
  /^\/api\/(?:discover|explore|search(?:\/all)?|platforms\/search|games\/[^/]+|goty\/search-games|catalog\/requests|catalog\/games\/[^/]+)$/i;

export function apiGateLimit(method: string, path: string): ApiGateLimit {
  if ((method === "GET" || method === "HEAD") && instanceLimitedRead.test(path)) return "instance";
  if (path.includes("billing")) return "checkout";
  if (path.startsWith("/api/media/") || /^\/api\/clubs\/[^/]+\/picture$/.test(path)) return "notes";
  if (path.includes("invites")) return "invite";
  if (path.includes("push")) return "push";
  return "catalog";
}

export const INSTANCE_READ_LIMIT = 60;
const INSTANCE_WINDOW_MS = 60_000;
const INSTANCE_ACTORS = 10_000;
const instanceReads = new Map<string, number[]>();

function allowInstanceRead(actor: string): boolean {
  const now = Date.now();
  const recent = (instanceReads.get(actor) ?? []).filter((at) => now - at < INSTANCE_WINDOW_MS);
  const allowed = recent.length < INSTANCE_READ_LIMIT;
  if (allowed) recent.push(now);
  instanceReads.delete(actor);
  instanceReads.set(actor, recent);
  if (instanceReads.size > INSTANCE_ACTORS) instanceReads.delete(instanceReads.keys().next().value as string);
  return allowed;
}

const gateResults = new Set<string>(["ok", "unauthenticated", "unassured", "limited"]);

export async function apiGate(
  db: DatabasePort,
  limit: ApiGateLimit | null,
  actor: string,
): Promise<ApiGateResult> {
  const result = await databaseGate(db, limit === "instance" ? null : limit);
  if (result === "ok" && limit === "instance" && !allowInstanceRead(actor)) return "limited";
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

let serviceClient: (ServiceDatabase & { url: string }) | null = null;

function supabaseService(): ServiceDatabase | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (serviceClient?.url !== url || serviceClient.key !== key)
    serviceClient = { url, key, client: createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
  return serviceClient;
}

const loggedServiceFailures = new Set<string>();

function logServiceFailure(status: number, code: string | undefined) {
  const reason = code || (status ? `HTTP ${status}` : "no answer");
  if (loggedServiceFailures.has(reason)) return;
  loggedServiceFailures.add(reason);
  console.error(
    status === 401 || status === 403
      ? `The Neon Data API refused the server as service_role (${reason}), so visitors get 503. Check POSTGREST_SERVICE_ROLE_KEY.`
      : `The Neon Data API did not answer the visitor limit (${reason}), so visitors get 503.`,
  );
}

export async function anonymousGate(headers: Headers): Promise<AnonymousGateResult> {
  const service = cfBackend ? serviceDatabase() : supabaseService();
  if (!service) return "unavailable";
  try {
    const { data, error, status } = await service.client.rpc("consume_anonymous_request_limit", {
      client_key: await anonymousClientKey(clientAddress(headers), service.key),
      bucket_name: "catalog",
    });
    if (error || typeof data !== "boolean") {
      if (cfBackend) logServiceFailure(status, error?.code);
      return "unavailable";
    }
    loggedServiceFailures.clear();
    return data ? "ok" : "limited";
  } catch {
    return "unavailable";
  }
}
