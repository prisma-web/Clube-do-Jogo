import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { uuidPattern } from "@clube/catalog-contracts";
export async function POST(request: Request) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  let id;
  try {
    id = (await request.json()).commentId;
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (typeof id !== "string" || !uuidPattern.test(id))
    return Response.json({ error: "Comentário inválido." }, { status: 400 });
  const { data: comment } = await db
    .from("club_comments")
    .select("id,club_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!comment)
    return Response.json(
      { error: "Comentário indisponível." },
      { status: 404 },
    );
  const admin = createAdminClient();
  if (!admin)
    return Response.json(
      { error: "Notificações indisponíveis." },
      { status: 503 },
    );
  const { error } = await admin
    .from("notification_outbox")
    .upsert(
      {
        club_id: comment.club_id,
        event_key: `comment:${id}`,
        payload: { commentId: id },
      },
      { onConflict: "event_key", ignoreDuplicates: true },
    );
  return error
    ? Response.json({ error: "Não foi possível enfileirar." }, { status: 503 })
    : Response.json({ queued: true }, { status: 202 });
}
