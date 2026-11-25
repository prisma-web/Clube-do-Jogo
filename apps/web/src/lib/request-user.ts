import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { headers } from "next/headers";
import { bearerToken } from "./supabase/bearer";

/**
 * Id of the signed-in caller of an API route, from the request's JWT.
 *
 * The proxy has already verified the token (getClaims) and run `api_gate`
 * (session_assured + rate limit) for every gated /api route, so handlers only need the
 * user id: getClaims() verifies the signature locally (JWKS) without the Auth server round
 * trip that getUser() costs. Bearer callers (mobile) pass their token explicitly because a
 * bearer client has no stored session. Authorization (membership, roles) stays in each
 * route and in RLS.
 */
export async function requestUserId(
  client: DataSupabaseClient,
): Promise<string | null> {
  const token = bearerToken((await headers()).get("authorization"));
  const { data, error } = await client.auth.getClaims(token ?? undefined);
  if (error) return null;
  const sub = data?.claims?.sub;
  return typeof sub === "string" && sub ? sub : null;
}

/**
 * JSON error for a failed database call in an API route. Postgres 42501 (no permission:
 * session not assured, verification step pending, not a member) is the caller's problem, so
 * it becomes 403 with a Portuguese message instead of a 500.
 */
export function databaseErrorResponse(error: unknown, fallback: string) {
  const code =
    error && typeof error === "object" && "code" in error
      ? (error as { code?: unknown }).code
      : null;
  if (code === "42501")
    return Response.json(
      {
        error:
          "Você não tem permissão para fazer isso. Entre novamente ou conclua a verificação em duas etapas.",
      },
      { status: 403 },
    );
  return Response.json({ error: fallback }, { status: 500 });
}
