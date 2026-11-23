import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  clubEventKey,
  clubPath,
  dispatchClubPushNotification,
  formatPushMonth,
  isClubManager,
  resolvePushClub,
} from "@/lib/push";
import { requestUserId } from "@/lib/request-user";

type RequestBody = { clubId?: unknown; gameId?: unknown; month?: unknown };

/**
 * Native (Expo) notice for a newly selected club game. The web notice for the
 * same change is already queued by `set_scoped_club_game` in the database
 * (`notification_outbox`, type `cycle`, cancelled on undo), so this route only
 * queues native deliveries.
 */
export async function POST(request: Request) {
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
  const gameId = typeof body.gameId === "string" ? body.gameId : "";
  const month = typeof body.month === "string" ? body.month : "";
  if (!gameId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const club = await resolvePushClub(supabase, user.id, body.clubId);
  if (!club || !isClubManager(club))
    return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ sent: 0, configured: false });

  const { data: cycle } = await admin
    .from("club_cycles")
    .select("game_id")
    .eq("club_id", club.id)
    .eq("month", month)
    .eq("status", "active")
    .maybeSingle();
  if (!cycle || cycle.game_id !== gameId)
    return NextResponse.json({ sent: 0, changed: false });
  const { data: game } = await admin
    .from("games")
    .select("title")
    .eq("id", gameId)
    .maybeSingle();
  const eventKey = `club-game:${month}:${gameId}`;
  const result = await dispatchClubPushNotification(admin, {
    clubId: club.id,
    eventKey,
    message: {
      title: `Novo jogo do mês · ${club.name}`,
      body: `${game?.title || "O novo jogo"} é o jogo de ${formatPushMonth(month)}!`,
      url: clubPath(club, "/jogo-do-mes"),
      tag: clubEventKey(club.id, `club-game:${month}`),
    },
    sendWeb: false,
  });
  return NextResponse.json(result);
}
