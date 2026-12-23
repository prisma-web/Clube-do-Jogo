import type { DatabasePort } from "@clube-do-jogo/data";
import { visitorLabels } from "@clube-do-jogo/domain";
import { uuidPattern } from "@clube/catalog-contracts";
import { NextResponse } from "next/server";
import { WorkerKeysUnavailableError } from "./request-identity";
import { visitorOnCloudflare } from "./request-user";
import { createClient } from "./supabase/server";
import { VisitorDatabasePausedError, withVisitorDatabase } from "./visitor-database";

export const PROFILE_NOT_FOUND = "Perfil não encontrado.";
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function answerPublicPage<T>(id: string, notFound: string, read: (db: DatabasePort) => Promise<T | null>): Promise<NextResponse> {
  try {
    if (!uuidPattern.test(id)) return NextResponse.json({ error: notFound }, { status: 404, headers: PRIVATE });
    const found = (await visitorOnCloudflare()) ? await withVisitorDatabase((open) => read(open())) : await read(await createClient());
    return found ? NextResponse.json(found, { headers: PRIVATE }) : NextResponse.json({ error: notFound }, { status: 404, headers: PRIVATE });
  } catch (error) {
    return publicPageFailure(error);
  }
}

export function publicPageFailure(error: unknown): NextResponse {
  if (error instanceof WorkerKeysUnavailableError) throw error;
  if (error instanceof VisitorDatabasePausedError)
    return NextResponse.json({ error: visitorLabels.paused }, { status: 429, headers: { ...PRIVATE, "Retry-After": String(error.retryAfterSeconds) } });
  console.error("Não foi possível abrir a página pública:", error);
  return NextResponse.json({ error: visitorLabels.failed }, { status: 503, headers: PRIVATE });
}
