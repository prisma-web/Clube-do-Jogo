import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { headers } from "next/headers";
import { bearerToken } from "./supabase/bearer";

export async function requestUserId(
  client: DataSupabaseClient,
): Promise<string | null> {
  const token = bearerToken((await headers()).get("authorization"));
  const { data, error } = await client.auth.getClaims(token ?? undefined);
  if (error) return null;
  const sub = data?.claims?.sub;
  return typeof sub === "string" && sub ? sub : null;
}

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
