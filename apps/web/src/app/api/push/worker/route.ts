import { untypedClient } from "@clube-do-jogo/data";
import { randomUUID } from "node:crypto";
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
import { cfBackend } from "@/lib/cf-backend";
import { cronAuthorized } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { runClubNotificationWorker } from "./club-notifications";

export const runtime = "nodejs";
export const maxDuration = 300;

async function work(request: Request) {
  if (!(await cronAuthorized(request)))
    return NextResponse.json({ error: "Nao autorizado." }, { status: 401 });
  if (cfBackend) return NextResponse.json({ handledBy: "cf-api" });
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
