import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { isNoteImageKey, NOTE_IMAGE_URLS_MAX_KEYS, noteImageKeyOwnedBy } from "@clube-do-jogo/domain";
import type { ApiUntrustedBody } from "@clube-do-jogo/data";
import { readBodyCapped, serverPrivateMedia, signNoteImageUrls } from "@/lib/media";

export const runtime = "nodejs";

const PRIVATE = { "Cache-Control": "private, no-store" };
const MAX_BODY_BYTES = 16_000;

function requestedKeys(body: ApiUntrustedBody<"noteImageUrls"> | null): string[] | null {
  const keys = body?.keys;
  if (!Array.isArray(keys) || !keys.length || keys.length > NOTE_IMAGE_URLS_MAX_KEYS) return null;
  return keys.every(isNoteImageKey) ? [...new Set(keys)] : null;
}

export const POST = identityRoute(async function POST(request: Request) {
  if (!serverPrivateMedia()) return new Response(null, { status: 404, headers: PRIVATE });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401, headers: PRIVATE });
  const raw = await readBodyCapped(request, MAX_BODY_BYTES);
  let body: ApiUntrustedBody<"noteImageUrls"> | null = null;
  try {
    body = raw ? JSON.parse(new TextDecoder().decode(raw)) : null;
  } catch {
    body = null;
  }
  const keys = requestedKeys(body);
  if (!keys) return Response.json({ error: "Imagens inválidas." }, { status: 400, headers: PRIVATE });
  if (!keys.every((key) => noteImageKeyOwnedBy(key, userId)))
    return Response.json({ error: "Você não tem acesso a esta imagem." }, { status: 403, headers: PRIVATE });
  try {
    return Response.json(await signNoteImageUrls(keys), { headers: PRIVATE });
  } catch (error) {
    console.error("Note image signing failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Não foi possível carregar as imagens agora." }, { status: 502, headers: PRIVATE });
  }
});
