import { uuidPattern } from "@clube/catalog-contracts";
import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";
import { CLUB_PICTURE_IMAGE, mediaImageLabels } from "@clube-do-jogo/domain";
import { readBodyCapped, serverMedia, storePicture } from "@/lib/media";

export const runtime = "nodejs";

export const POST = identityRoute(async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!serverMedia()) return new Response(null, { status: 404 });
  const { id } = await params;
  if (!uuidPattern.test(id)) return Response.json({ error: "Clube inválido." }, { status: 400 });
  const db = await createClient();
  const userId = await requestUserId(db);
  if (!userId) return Response.json({ error: "Não autorizado." }, { status: 401 });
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
    return Response.json({ error: mediaImageLabels.tooBigAfterEncoding }, { status: 413 });
  let url: string;
  try {
    const stored = await storePicture("clubs", id, bytes, CLUB_PICTURE_IMAGE);
    if ("problem" in stored) return Response.json({ error: stored.problem }, { status: 400 });
    url = stored.url;
  } catch (error) {
    console.error("Club picture upload failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: mediaImageLabels.uploadFailed }, { status: 502 });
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
});
