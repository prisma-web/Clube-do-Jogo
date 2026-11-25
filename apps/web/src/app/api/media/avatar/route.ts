import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { AVATAR_IMAGE } from "@/lib/media-image";
import { readBodyCapped, serverMedia, storePicture } from "@/lib/media";

export const runtime = "nodejs";

/**
 * POST /api/media/avatar, body = the image bytes (WebP, JPEG or PNG, ≤ 200 KB, ≤ 512 px; the
 * editor compresses to WebP first). Stores avatars/<user-id>/<sha256>.<ext> in the media bucket
 * and answers { url }; the profile editor then saves it as avatar_url like a typed link, so
 * avatar_crop keeps working. 404 when the media bucket is not configured.
 */
export async function POST(request: Request) {
  if (!serverMedia()) return new Response(null, { status: 404 });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401 });
  const bytes = await readBodyCapped(request, AVATAR_IMAGE.maxBytes);
  if (!bytes)
    return Response.json({ error: "A imagem passou de 200 KB. Escolha outra imagem." }, { status: 413 });
  try {
    const stored = await storePicture("avatars", userId, bytes, AVATAR_IMAGE);
    if ("problem" in stored) return Response.json({ error: stored.problem }, { status: 400 });
    return Response.json({ url: stored.url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Avatar upload failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Não foi possível enviar a foto agora." }, { status: 502 });
  }
}
