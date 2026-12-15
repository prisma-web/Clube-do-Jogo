import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { headers } from "next/headers";
import { cfBackend } from "./cf-backend";
import { requestIdentity } from "./request-identity";

export async function requestUserId(
  client: DataSupabaseClient,
): Promise<string | null> {
  return (await requestIdentity(await headers(), client))?.userId ?? null;
}

export async function visitorOnCloudflare(): Promise<boolean> {
  return cfBackend !== null && !(await requestIdentity(await headers(), null));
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
