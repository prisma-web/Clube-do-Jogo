import type { Env } from "../env";
import type { Fetcher } from "../push/message";
import { Postgrest, rowsOf, type PostgrestResult } from "../realtime/postgrest";

export type EnsureProfileInput = { userId: string; name: string | null; avatarUrl: string | null };

export type EnsureProfileOutcome =
  | { kind: "skipped" }
  | { kind: "ready"; created: boolean }
  | { kind: "deleted" }
  | { kind: "failed"; status: number };

const ACCOUNT_DELETED = /account deleted/i;

export function serviceDatabase(env: Env, fetch: Fetcher): Postgrest | null {
  return env.POSTGREST_SERVICE_ROLE_KEY ? Postgrest.for(fetch, env, env.POSTGREST_SERVICE_ROLE_KEY) : null;
}

function isDeletedAccount(result: PostgrestResult): boolean {
  const body = rowsOf(result.body)[0];
  return (result.status === 401 || result.status === 403) && body?.code === "42501" && ACCOUNT_DELETED.test(String(body.message ?? ""));
}

export async function ensureProfile(env: Env, fetch: Fetcher, input: EnsureProfileInput): Promise<EnsureProfileOutcome> {
  const db = serviceDatabase(env, fetch);
  if (!db) return { kind: "skipped" };
  const result = await db
    .rpc("ensure_profile", { p_user_id: input.userId, p_display_name: input.name, p_avatar_url: input.avatarUrl })
    .catch((error: unknown) => {
      console.error("ensure_profile failed", error);
      return null;
    });
  if (!result) return { kind: "failed", status: 0 };
  if (result.ok) return { kind: "ready", created: rowsOf(result.body)[0]?.created === true };
  if (isDeletedAccount(result)) return { kind: "deleted" };
  console.error("ensure_profile refused", result.status, result.body);
  return { kind: "failed", status: result.status };
}
