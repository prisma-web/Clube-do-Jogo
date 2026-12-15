import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { parseVotePrivacy } from "@clube-do-jogo/domain";
import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  clubPath,
  dispatchClubPushNotification,
  isNativePushConfigured,
  isPushConfigured,
  resolvePushClub,
} from "@/lib/push";
import {
  ACTIVE_RANKING_FORMULA,
  compareRankingItems,
  rankingScore,
  voteChoices,
} from "@/lib/ranking";
import type { Game, VoteChoice } from "@/lib/types";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";

type RequestBody = {
  clubId?: unknown;
  voteMonth?: unknown;
  previousLeaderId?: unknown;
  leaderId?: unknown;
};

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
  const voteMonth = typeof body.voteMonth === "string" ? body.voteMonth : "";
  const previousLeaderId =
    typeof body.previousLeaderId === "string" ? body.previousLeaderId : null;
  const expectedLeaderId =
    typeof body.leaderId === "string" ? body.leaderId : null;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(voteMonth))
    return NextResponse.json({ error: "Mês inválido." }, { status: 400 });

  const club = await resolvePushClub(supabase, user.id, body.clubId);
  if (!club)
    return NextResponse.json({ error: "Clube indisponível." }, { status: 403 });

  const { data: privacy } = await supabase.rpc("club_vote_privacy", { target_club: club.id });
  if (parseVotePrivacy(privacy).secret)
    return NextResponse.json({ sent: 0, changed: false, secret: true });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ sent: 0, configured: false });
  if (!isPushConfigured() && !isNativePushConfigured()) {
    return NextResponse.json({
      sent: 0,
      configured: false,
      native: { queued: 0, configured: false },
    });
  }

  const { data: rawVotes, error: votesError } = await admin
    .from("votes")
    .select("game_id, choice")
    .eq("club_id", club.id)
    .eq("vote_month", voteMonth);
  if (votesError)
    return databaseErrorResponse(
      votesError,
      "Não foi possível carregar os votos.",
    );
  const votes = (rawVotes || []).filter((vote) =>
    voteChoices.includes(vote.choice as VoteChoice),
  ) as Array<{ game_id: string; choice: VoteChoice }>;
  const gameIds = Array.from(new Set(votes.map((vote) => vote.game_id)));
  if (!gameIds.length) {
    await admin.rpc("claim_ranking_leader_notification", rpcArgsWithNulls<"claim_ranking_leader_notification">({
      target_club_id: club.id,
      target_vote_month: voteMonth,
      expected_previous_leader_id: previousLeaderId,
      new_leader_id: null,
    }));
    return NextResponse.json({ sent: 0, changed: false });
  }

  const [
    { data: games, error: gamesError },
    { data: members, error: membersError },
  ] = await Promise.all([
    admin.from("games").select("*").in("id", gameIds),
    admin
      .from("club_memberships")
      .select("user_id")
      .eq("club_id", club.id)
      .eq("status", "active"),
  ]);
  const memberIds = (members || []).map((member) => member.user_id as string);
  const { data: completed, error: completedError } =
    ACTIVE_RANKING_FORMULA === "legacy" && memberIds.length
      ? await admin
          .from("game_progress")
          .select("game_id")
          .eq("status", "finished")
          .in("game_id", gameIds)
          .in("user_id", memberIds)
      : { data: [] as Array<{ game_id: string }>, error: null };
  if (gamesError || membersError || completedError)
    return databaseErrorResponse(
      gamesError || membersError || completedError,
      "Não foi possível calcular o ranking.",
    );

  const leader = ((games || []) as Game[])
    .map((game) => {
      const choiceCounts = Object.fromEntries(
        voteChoices.map((choice) => [
          choice,
          votes.filter(
            (vote) => vote.game_id === game.id && vote.choice === choice,
          ).length,
        ]),
      ) as Record<VoteChoice, number>;
      const completedCount = (completed || []).filter(
        (progress) => progress.game_id === game.id,
      ).length;
      return {
        game,
        choiceCounts,
        totalPoints: rankingScore(
          ACTIVE_RANKING_FORMULA,
          game,
          choiceCounts,
          completedCount,
        ),
      };
    })
    .sort(compareRankingItems)[0]?.game;
  if (!leader || (expectedLeaderId && expectedLeaderId !== leader.id))
    return NextResponse.json({ sent: 0, changed: false });

  const { data: changed, error: stateError } = await admin.rpc(
    "claim_ranking_leader_notification",
    rpcArgsWithNulls<"claim_ranking_leader_notification">({
      target_club_id: club.id,
      target_vote_month: voteMonth,
      expected_previous_leader_id: previousLeaderId,
      new_leader_id: leader.id,
    }),
  );
  if (stateError)
    return databaseErrorResponse(
      stateError,
      "Não foi possível registrar a liderança.",
    );
  const notification = {
    clubId: club.id,
    eventKey: `ranking-leader:${voteMonth}:${leader.id}`,
    message: {
      title: `Liderança alterada · ${club.name}`,
      body: `${leader.title} tomou a liderança no ranking!`,
      url: clubPath(club, "/ranking"),
      tag: `club:${club.id}:ranking-leader:${voteMonth}`,
    },
  };
  if (!changed) {
    if (previousLeaderId && previousLeaderId !== leader.id) {
      const retry = await dispatchClubPushNotification(admin, {
        ...notification,
        sendWeb: false,
      });
      return NextResponse.json({ ...retry, changed: false });
    }
    return NextResponse.json({
      sent: 0,
      configured: isPushConfigured(),
      native: { queued: 0, configured: isNativePushConfigured() },
      changed: false,
    });
  }

  const result = await dispatchClubPushNotification(admin, {
    ...notification,
    sendWeb: isPushConfigured(),
  });
  return NextResponse.json({ ...result, changed: true });
});
