import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { createAdminClient } from "@/lib/supabase/admin";

type PushSubscriptionPayload = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

// Hosts dos serviços de push dos navegadores. O endpoint é usado depois pelo
// client admin (service-role) para enviar notificações, então restringimos os
// destinos permitidos para evitar SSRF cego contra a rede interna.
const ALLOWED_PUSH_HOSTS = [
  "android.googleapis.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "updates-autopush.stage.mozaws.net",
  "updates-autopush.dev.mozaws.net",
  ".notify.windows.com",
  ".push.apple.com",
];

function isAllowedEndpoint(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return false;
  return ALLOWED_PUSH_HOSTS.some((host) =>
    host.startsWith(".") ? url.hostname.endsWith(host) : url.hostname === host,
  );
}

async function readJson(request: Request) {
  try {
    return (await request.json()) as PushSubscriptionPayload;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  // The proxy already verified the token and ran api_gate (session_assured, MFA, rate limit).
  const userId = await requestUserId(supabase);
  if (!userId)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const body = await readJson(request);
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const auth = typeof body?.keys?.auth === "string" ? body.keys.auth : "";
  if (!endpoint || !p256dh || !auth)
    return NextResponse.json(
      { error: "Assinatura inválida." },
      { status: 400 },
    );
  if (!isAllowedEndpoint(endpoint))
    return NextResponse.json(
      { error: "Endpoint de push não permitido." },
      { status: 400 },
    );

  // A browser keeps one endpoint across sign-ins. When another account still owns it (it signed out
  // without releasing it, or its session expired), RLS would refuse the upsert forever and that
  // account would keep receiving its notices here. Holding the endpoint together with its keys
  // proves control of this browser, so the stale row is handed over to the caller.
  const admin = createAdminClient();
  if (admin) {
    const { data: current, error: lookupError } = await admin
      .from("push_subscriptions")
      .select("id,user_id,p256dh,auth")
      .eq("endpoint", endpoint)
      .maybeSingle();
    if (lookupError)
      return NextResponse.json(
        { error: "Não foi possível salvar a assinatura." },
        { status: 503 },
      );
    if (current && current.user_id !== userId) {
      if (current.p256dh !== p256dh || current.auth !== auth)
        return NextResponse.json(
          { error: "Esta assinatura pertence a outra conta." },
          { status: 409 },
        );
      const { error: releaseError } = await admin
        .from("push_subscriptions")
        .delete()
        .eq("id", current.id)
        .eq("user_id", current.user_id);
      if (releaseError)
        return NextResponse.json(
          { error: "Não foi possível salvar a assinatura." },
          { status: 503 },
        );
    }
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error)
    return NextResponse.json(
      { error: "Não foi possível salvar a assinatura." },
      { status: 500 },
    );
  return NextResponse.json({ ok: true });
}

/** Called before sign-out: this browser stops receiving the caller's notifications. */
export async function DELETE(request: Request) {
  const supabase = await createClient();
  // The proxy already verified the token and ran api_gate (session_assured, MFA, rate limit).
  const userId = await requestUserId(supabase);
  if (!userId)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const body = await readJson(request);
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint || endpoint.length > 2048)
    return NextResponse.json(
      { error: "Assinatura inválida." },
      { status: 400 },
    );
  // RLS limits the delete to the caller's own row.
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .eq("user_id", userId);
  if (error)
    return NextResponse.json(
      { error: "Não foi possível cancelar a assinatura." },
      { status: 500 },
    );
  return NextResponse.json({ ok: true });
}
