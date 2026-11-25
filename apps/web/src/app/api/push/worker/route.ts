import { untypedClient } from "@clube-do-jogo/data";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  isNativePushConfigured,
  isPushConfigured,
  sendPushNotification,
} from "@/lib/push";
import {
  createExpoPushTransport,
  createSupabaseNativePushStore,
  enqueueNativePushNotification,
  runNativePushWorker,
} from "@/lib/push-native";
import { createAdminClient } from "@/lib/supabase/admin";
import { runClubNotificationWorker } from "./club-notifications";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return (
    provided.length === expected.length &&
    timingSafeEqual(Uint8Array.from(provided), Uint8Array.from(expected))
  );
}

/**
 * Scheduled every 1–5 minutes. In order:
 * 1. meeting reminders that are due become in-app notifications (+ push jobs);
 * 2. per-person push jobs of the outbox are sent (web push) and queued (native);
 * 3. the native (Expo) delivery queue is processed, which includes what step 2 queued.
 * Steps 1–2 run without Expo; step 3 needs EXPO_PROJECT_ID.
 */
async function work(request: Request) {
  if (!authorized(request))
    return NextResponse.json({ error: "Nao autorizado." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin)
    return NextResponse.json(
      { error: "Supabase nao configurado." },
      { status: 503 },
    );
  const webConfigured = isPushConfigured();
  const nativeConfigured = isNativePushConfigured();
  let failed = false;

  let club: Awaited<ReturnType<typeof runClubNotificationWorker>> | null = null;
  try {
    club = await runClubNotificationWorker({
      rpc: (name, args) => untypedClient(admin).rpc(name, args),
      sendWeb: webConfigured
        ? (message, userId) => sendPushNotification(admin, message, [userId])
        : undefined,
      enqueueNative: nativeConfigured
        ? (eventKey, message, userId) =>
            enqueueNativePushNotification(admin, eventKey, message, [userId])
        : undefined,
      // Leave most of the function's time to the native queue below.
      budgetMs: 60_000,
    });
    failed = club.errors.length > 0;
  } catch {
    failed = true;
  }

  let native: Awaited<ReturnType<typeof runNativePushWorker>> | null = null;
  if (nativeConfigured) {
    try {
      native = await runNativePushWorker(
        createSupabaseNativePushStore(admin, randomUUID()),
        createExpoPushTransport(),
      );
    } catch {
      failed = true;
    }
  }

  // The native counters stay at the top level, as before, for whoever reads this response.
  return NextResponse.json(
    {
      ...(native || {}),
      club,
      native: { configured: nativeConfigured, processed: Boolean(native) },
      ...(failed
        ? { error: "Nao foi possivel processar todas as notificacoes." }
        : {}),
    },
    { status: failed ? 500 : 200 },
  );
}

export async function GET(request: Request) {
  return work(request);
}

export async function POST(request: Request) {
  return work(request);
}
