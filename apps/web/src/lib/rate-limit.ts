import type { SupabaseClient } from "@supabase/supabase-js";

export type RateLimitBucket = "catalog" | "invite" | "checkout" | "push";
export type ApiGateResult = "ok" | "unauthenticated" | "unassured" | "limited";

const gateResults = new Set<string>(["ok", "unauthenticated", "unassured", "limited"]);

/**
 * Session assurance (live session row, aal2 when the account has a verified factor) and
 * the per-user rate limit in one database round trip: `public.api_gate`. A null bucket
 * checks the session only. Any unexpected error fails closed as "unassured".
 */
export async function apiGate(
  db: SupabaseClient,
  bucket: RateLimitBucket | null,
): Promise<ApiGateResult> {
  const { data, error } = await db.rpc("api_gate", { bucket_name: bucket });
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

export async function rateLimit(db: SupabaseClient, bucket: RateLimitBucket) {
  const { data, error } = await db.rpc("consume_request_limit", {
    bucket_name: bucket,
  });
  return !error && data === true;
}
