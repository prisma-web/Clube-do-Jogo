import { ClubRpcError, fetchPublicInvite, type DatabasePort } from "@clube-do-jogo/data";
import { visitorLabels } from "@clube-do-jogo/domain";
import { isInviteToken } from "@clube-do-jogo/domain/invites";
import { uuidPattern } from "@clube/catalog-contracts";
import { NextResponse } from "next/server";
import { anonymousGate } from "./rate-limit";
import { requestIdentity, WorkerKeysUnavailableError } from "./request-identity";
import { visitorOnCloudflare } from "./request-user";
import { createClient } from "./supabase/server";
import { VisitorDatabasePausedError, withVisitorDatabase } from "./visitor-database";

export const PROFILE_NOT_FOUND = "Perfil não encontrado.";
const INVITE_NOT_FOUND = "Convite não encontrado.";
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function answerPublicPage<T>(id: string, notFound: string, read: (db: DatabasePort) => Promise<T | null>): Promise<NextResponse> {
  return uuidPattern.test(id) ? answer(notFound, read) : missing(notFound);
}

export async function answerInvite(request: Request, token: string): Promise<NextResponse> {
  if (!isInviteToken(token)) return missing(INVITE_NOT_FOUND);
  const db = await createClient();
  if (!(await requestIdentity(request.headers, db)) && (await anonymousGate(request.headers)) === "limited")
    return NextResponse.json({ error: visitorLabels.tooMany }, { status: 429, headers: { ...PRIVATE, "Retry-After": "60" } });
  return answer(INVITE_NOT_FOUND, (reader) => fetchPublicInvite(reader, token));
}

const missing = (error: string) => NextResponse.json({ error }, { status: 404, headers: PRIVATE });

async function answer<T>(notFound: string, read: (db: DatabasePort) => Promise<T | null>): Promise<NextResponse> {
  try {
    const found = (await visitorOnCloudflare()) ? await withVisitorDatabase((open) => read(open())) : await read(await createClient());
    return found ? NextResponse.json(found, { headers: PRIVATE }) : missing(notFound);
  } catch (error) {
    return failure(error);
  }
}

function failure(error: unknown): NextResponse {
  if (error instanceof WorkerKeysUnavailableError) throw error;
  if (error instanceof VisitorDatabasePausedError)
    return NextResponse.json({ error: visitorLabels.paused }, { status: 429, headers: { ...PRIVATE, "Retry-After": String(error.retryAfterSeconds) } });
  if (error instanceof ClubRpcError && error.key?.startsWith("invite_")) return NextResponse.json({ error: error.message }, { status: 410, headers: PRIVATE });
  console.error("Não foi possível abrir a página pública:", error);
  return NextResponse.json({ error: visitorLabels.failed }, { status: 503, headers: PRIVATE });
}
