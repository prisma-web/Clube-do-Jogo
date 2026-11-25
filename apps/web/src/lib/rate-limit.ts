import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { createClient } from "@supabase/supabase-js";
import type { DataSupabaseClient } from "@clube-do-jogo/data";

// Buckets of consume_request_limit (supabase/migrations/20261127010000_phase2_notifications.sql).
export type RateLimitBucket = "catalog" | "invite" | "checkout" | "push" | "notes";
export type ApiGateResult = "ok" | "unauthenticated" | "unassured" | "limited";

const gateResults = new Set<string>(["ok", "unauthenticated", "unassured", "limited"]);

/**
 * Session assurance (live session row, aal2 when the account has a verified factor) and
 * the per-user rate limit in one database round trip: `public.api_gate`. A null bucket
 * checks the session only. Any unexpected error fails closed as "unassured".
 */
export async function apiGate(
  db: DataSupabaseClient,
  bucket: RateLimitBucket | null,
): Promise<ApiGateResult> {
  const { data, error } = await db.rpc("api_gate", rpcArgsWithNulls<"api_gate">({ bucket_name: bucket }));
  if (!error && typeof data === "string" && gateResults.has(data))
    return data as ApiGateResult;
  // Rollout safety: api_gate arrives in migration 20261126030000. Until it is applied,
  // PostgREST answers PGRST202 (function not found) and the previous two calls are used.
  if (error?.code === "PGRST202") {
    const { data: assured, error: sessionError } =
      await db.rpc("session_assured");
    if (sessionError || assured !== true) return "unassured";
    if (bucket && !(await rateLimit(db, bucket))) return "limited";
    return "ok";
  }
  return "unassured";
}

export async function rateLimit(db: DataSupabaseClient, bucket: RateLimitBucket) {
  const { data, error } = await db.rpc("consume_request_limit", {
    bucket_name: bucket,
  });
  return !error && data === true;
}

// ───────────────────────── signed out ─────────────────────────

export type AnonymousGateResult = "ok" | "limited" | "unavailable";

/**
 * The caller's address as the platform saw it. On Vercel `x-real-ip` (and the first hop of
 * `x-forwarded-for`, which Vercel overwrites) is the client; elsewhere these headers are only as
 * trustworthy as the proxy in front. Without one, every caller shares the "unknown" key.
 */
export function clientAddress(headers: Headers) {
  const raw =
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "";
  return limitAddress(raw);
}

/**
 * The unit a limit counts: an IPv4 address, or the /64 network of an IPv6 address (one machine
 * usually holds a whole /64, so counting single addresses would let it rotate past the limit).
 */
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

/**
 * What the database stores for an address: HMAC-SHA256 under a server secret, 128 bits in hex.
 * The raw address never leaves the server, and the key cannot be reversed by enumerating IPv4.
 */
export async function anonymousClientKey(address: string, secret: string) {
  if (hmacKey?.secret !== secret)
    hmacKey = {
      secret,
      key: crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    };
  const signature = await crypto.subtle.sign("HMAC", await hmacKey.key, encoder.encode(`anonymous-limit:${address}`));
  return Array.from(new Uint8Array(signature).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

let serviceClient: { url: string; key: string; client: DataSupabaseClient } | null = null;

/**
 * The per-address limit for signed-out catalog reads: `public.consume_anonymous_request_limit`
 * (60 a minute per address, 1200 a minute for all signed-out callers), held in the database so it
 * works across serverless instances. Only the service role may call it, so nobody can spend another
 * address's quota directly. Without the service role, or on any error, it fails closed.
 */
export async function anonymousGate(headers: Headers): Promise<AnonymousGateResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return "unavailable";
  if (serviceClient?.url !== url || serviceClient.key !== key)
    serviceClient = { url, key, client: createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
  try {
    const { data, error } = await serviceClient.client.rpc("consume_anonymous_request_limit", {
      client_key: await anonymousClientKey(clientAddress(headers), key),
      bucket_name: "catalog",
    });
    if (error || typeof data !== "boolean") return "unavailable";
    return data ? "ok" : "limited";
  } catch {
    return "unavailable";
  }
}
