import { uuidPattern } from "@clube/catalog-contracts";
import { MAX_THRESHOLD_GAMES } from "@clube-do-jogo/data";
import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  clubPath,
  dispatchClubPushNotification,
  resolvePushClub,
} from "@/lib/push";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";

type RequestBody = {
  clubId?: unknown;
  action?: unknown;
  voteMonth?: unknown;
  gameId?: unknown;
  gameIds?: unknown;
};
type ThresholdRecipient = {
  recipient_user_id: string;
  notification_sequence: number;
};

function savedGameIds({ gameId, gameIds = [] }: RequestBody): string[] | null {
  if (!Array.isArray(gameIds) || gameIds.length > MAX_THRESHOLD_GAMES) return null;
  const sent: unknown[] = gameId === undefined ? gameIds : [gameId, ...gameIds];
  if (!sent.every((id) => typeof id === "string" && uuidPattern.test(id))) return null;
  const ids = new Set((sent as string[]).map((id) => id.toLowerCase()));
  if (!ids.size || ids.size > MAX_THRESHOLD_GAMES) return null;
  return [...ids];
}

function validMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export const POST = identityRoute(async function POST(request: Request) {
  const supabase = await createClient();
  const userId = await requestUserId(supabase);
  const user = userId ? { id: userId } : null;
  if (!user)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (!validMonth(body.voteMonth))
    return NextResponse.json({ error: "Mês inválido." }, { status: 400 });
  const voteMonth = body.voteMonth;
  const club = await resolvePushClub(supabase, user.id, body.clubId);
  if (!club)
    return NextResponse.json({ error: "Clube indisponível." }, { status: 403 });
  const action = body.action;

  if (action === "opened" || action === "closed") {
    const rpc =
      action === "opened"
        ? "open_vote_threshold_notification"
        : "complete_vote_threshold_notification";
    const { data, error } = await supabase.rpc(rpc, {
      target_club_id: club.id,
      target_vote_month: voteMonth,
    });
    if (error)
      return databaseErrorResponse(
        error,
        "Não foi possível atualizar o aviso.",
      );
    return NextResponse.json({ changed: Boolean(data) });
  }

  const gameIds = savedGameIds(body);
  if (action !== "vote-saved" || !gameIds)
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ sent: 0, configured: false });

  const remaining = new Set(gameIds);
  let broughtFirst = false;
  while (remaining.size && !broughtFirst) {
    const { data: votes, error: votesError } = await admin
      .from("votes")
      .select("game_id, user_id")
      .eq("club_id", club.id)
      .eq("vote_month", voteMonth)
      .in("game_id", [...remaining])
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (votesError)
      return databaseErrorResponse(
        votesError,
        "Não foi possível validar o jogo.",
      );
    const unresolved = remaining.size;
    for (const vote of votes ?? []) {
      if (!remaining.delete(vote.game_id)) continue;
      if (vote.user_id === user.id) {
        broughtFirst = true;
        break;
      }
    }
    if (remaining.size === unresolved) break;
  }
  if (!broughtFirst) return NextResponse.json({ sent: 0, changed: false });

  const { data: recipients, error: recipientsError } = await admin.rpc(
    "claim_vote_threshold_notifications",
    {
      target_club_id: club.id,
      target_vote_month: voteMonth,
      source_user_id: user.id,
    },
  );
  if (recipientsError)
    return databaseErrorResponse(
      recipientsError,
      "Não foi possível registrar os avisos.",
    );

  const thresholdRecipients = (recipients || []) as ThresholdRecipient[];
  const results = await Promise.all(
    thresholdRecipients.map(async (recipient) => {
      const recipientId = recipient.recipient_user_id;
      const sequence = Number(recipient.notification_sequence);
      return dispatchClubPushNotification(admin, {
        clubId: club.id,
        eventKey: `vote-threshold:${voteMonth}:${recipientId}:${sequence}`,
        message: {
          title: `Novos jogos entraram na votação · ${club.name}`,
          body: "Dê sua opinião.",
          url: clubPath(club, "/ranking"),
          tag: `club:${club.id}:vote-threshold:${voteMonth}`,
        },
        userIds: [recipientId],
      });
    }),
  );
  return NextResponse.json({
    changed: results.length > 0,
    recipients: results.length,
    deliveries: results,
  });
});
