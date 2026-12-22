import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { eachAtOnce } from "@/lib/at-once";
import { cfBackend } from "@/lib/cf-backend";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  clubEventKey,
  dispatchClubPushNotification,
  isClubManager,
  isNativePushConfigured,
  isPushConfigured,
  resolvePushClub,
} from "@/lib/push";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";

type RequestBody = { clubId?: unknown; clubMonth?: unknown };

const REWARDS_AT_ONCE = 8;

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
  const clubMonth = typeof body.clubMonth === "string" ? body.clubMonth : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(clubMonth))
    return NextResponse.json({ error: "Mês inválido." }, { status: 400 });

  const club = await resolvePushClub(supabase, user.id, body.clubId);
  if (!club || !isClubManager(club))
    return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ sent: 0, configured: false });

  const { data: rewards, error: rewardsError } = await admin
    .from("club_rewards")
    .select("id")
    .eq("club_id", club.id)
    .eq("club_month", clubMonth);
  if (rewardsError)
    return databaseErrorResponse(
      rewardsError,
      "Não foi possível carregar recompensas.",
    );
  const rewardIds = (rewards || []).map((reward) => reward.id as string);
  if (!rewardIds.length) return NextResponse.json({ sent: 0 });
  const { data: grants, error: grantsError } = await admin
    .from("user_reward_grants")
    .select("id, user_id")
    .in("reward_id", rewardIds);
  if (grantsError)
    return databaseErrorResponse(
      grantsError,
      "Não foi possível carregar recompensas distribuídas.",
    );

  let sent = 0;
  let queued = 0;
  let nativeError = false;
  let refusal = null as Response | null;
  await eachAtOnce(grants || [], REWARDS_AT_ONCE, async (grant) => {
    const eventKey = `reward:${grant.id}`;
    const notification = {
      clubId: club.id,
      eventKey,
      message: {
        title: `Nova recompensa · ${club.name}`,
        body: "Você tem uma nova recompensa!",
        url: "/perfil",
        tag: clubEventKey(club.id, eventKey),
      },
      userIds: [grant.user_id as string],
    };
    const delivery = {
      event_key: clubEventKey(club.id, eventKey),
      user_id: grant.user_id,
    };
    if (cfBackend) {
      const sentBefore = await admin
        .from("push_notification_deliveries")
        .select("user_id")
        .match(delivery)
        .maybeSingle();
      if (sentBefore.error) {
        refusal ??= databaseErrorResponse(
          sentBefore.error,
          "Não foi possível registrar a notificação.",
        );
        return "stop";
      }
      if (sentBefore.data) return "next";
    }
    let sendWeb = !cfBackend && isPushConfigured();
    if (sendWeb) {
      const claim = await admin.from("push_notification_deliveries").insert(delivery);
      if (claim.error?.code === "23505") sendWeb = false;
      else if (claim.error) {
        await dispatchClubPushNotification(admin, {
          ...notification,
          sendWeb: false,
        });
        refusal ??= NextResponse.json(
          { error: "Não foi possível registrar a notificação." },
          { status: 500 },
        );
        return "stop";
      }
    }
    const result = await dispatchClubPushNotification(admin, {
      ...notification,
      sendWeb,
    });
    sent += result.sent;
    queued += result.native.queued;
    if ("error" in result.native) nativeError = true;
    else if (cfBackend && result.native.configured)
      await admin.from("push_notification_deliveries").insert(delivery);
    return "next";
  });
  if (refusal) return refusal;
  return NextResponse.json({
    sent,
    configured: isPushConfigured(),
    native: {
      queued,
      configured: isNativePushConfigured(),
      ...(nativeError ? { error: "native_enqueue_failed" } : {}),
    },
  });
});
