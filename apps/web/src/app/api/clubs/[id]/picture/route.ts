import { uuidPattern } from "@clube/catalog-contracts";
import { createClient } from "@/lib/supabase/server";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";
import { CLUB_PICTURE_IMAGE } from "@/lib/media-image";
import { readBodyCapped, serverMedia, storePicture } from "@/lib/media";

export const runtime = "nodejs";

/**
 * POST /api/clubs/<id>/picture, body = the image bytes (WebP, JPEG or PNG within the club picture
 * rules; the settings screen compresses to WebP first). Admins and owners only: stores
 * clubs/<club-id>/<sha256>.<ext> in the media bucket, then set_club_picture_url records it and
 * answers { url, updatedAt }. Removing stays set_club_picture(club, NULL). 404 without the bucket.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!serverMedia()) return new Response(null, { status: 404 });
  const { id } = await params;
  if (!uuidPattern.test(id)) return Response.json({ error: "Clube inválido." }, { status: 400 });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401 });
  // Checked before storing anything, so only admins can add files under clubs/<id>/.
  const { data: member } = await db
    .from("club_memberships")
    .select("role")
    .eq("club_id", id)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (!member || !["admin", "owner"].includes(member.role))
    return Response.json({ error: "Só administradores trocam a imagem do clube." }, { status: 403 });
  const bytes = await readBodyCapped(request, CLUB_PICTURE_IMAGE.maxBytes);
  if (!bytes)
    return Response.json({ error: "A imagem ficou grande demais. Escolha outra imagem." }, { status: 413 });
  let url: string;
  try {
    const stored = await storePicture("clubs", id, bytes, CLUB_PICTURE_IMAGE);
    if ("problem" in stored) return Response.json({ error: stored.problem }, { status: 400 });
    url = stored.url;
  } catch (error) {
    console.error("Club picture upload failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Não foi possível enviar a foto agora." }, { status: 502 });
  }
  const { data, error } = await db.rpc("set_club_picture_url", { target_club: id, picture_url: url });
  if (error) {
    if (/rate_limited/.test(error.message))
      return Response.json({ error: error.hint || "Muitas alterações em pouco tempo. Aguarde um minuto." }, { status: 429 });
    if (/club_admin_required/.test(error.message))
      return Response.json({ error: "Só administradores trocam a imagem do clube." }, { status: 403 });
    return databaseErrorResponse(error, "Não foi possível salvar a imagem do clube.");
  }
  return Response.json({ url, updatedAt: data }, { headers: { "Cache-Control": "no-store" } });
}
