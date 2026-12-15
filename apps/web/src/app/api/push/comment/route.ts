import { identityRoute } from "@/lib/api-route";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { uuidPattern } from "@clube/catalog-contracts";
import {
  clubPath,
  clubPushRecipients,
  clubEventKey,
  isNativePushConfigured,
} from "@/lib/push";
import { enqueueNativePushNotification } from "@/lib/push-native";
import { requestUserId } from "@/lib/request-user";

export const POST = identityRoute(async function POST(request: Request) {
  const db = await createClient();
  const userId = await requestUserId(db);
  const user = userId ? { id: userId } : null;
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
  const { error } = await admin.from("notification_outbox").upsert(
    {
      club_id: comment.club_id,
      event_key: `comment:${id}`,
      payload: { commentId: id },
    },
    { onConflict: "event_key", ignoreDuplicates: true },
  );
  if (error)
    return Response.json(
      { error: "Não foi possível enfileirar." },
      { status: 503 },
    );
  if (isNativePushConfigured()) {
    try {
      const { data: club } = await admin
        .from("clubs")
        .select("slug")
        .eq("id", comment.club_id)
        .is("archived_at", null)
        .maybeSingle();
      if (club) {
        const recipients = await clubPushRecipients(
          admin,
          comment.club_id,
          undefined,
          user.id,
        );
        await enqueueNativePushNotification(
          admin,
          clubEventKey(comment.club_id, `comment:${id}`),
          {
            title: "Nova conversa no seu clube",
            body: "Abra o clube para acompanhar.",
            url: clubPath(club, "/conversa"),
            tag: clubEventKey(comment.club_id, `comment:${id}`),
          },
          recipients,
        );
      }
    } catch {
    }
  }
  return Response.json({ queued: true }, { status: 202 });
});
