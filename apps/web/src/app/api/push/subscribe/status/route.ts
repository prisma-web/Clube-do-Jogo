import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";

/**
 * Whether this browser's push endpoint belongs to the signed-in account. The browser subscription
 * outlives sign-outs, so "the browser has a subscription" does not mean "this account is subscribed".
 * POST keeps the endpoint out of URLs and access logs.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  // The proxy already verified the token and ran api_gate (session_assured, MFA, rate limit).
  const userId = await requestUserId(supabase);
  if (!userId)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  let endpoint = "";
  try {
    const body = (await request.json()) as { endpoint?: unknown };
    endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  } catch {
    endpoint = "";
  }
  if (!endpoint || endpoint.length > 2048)
    return NextResponse.json(
      { error: "Assinatura inválida." },
      { status: 400 },
    );
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id")
    .eq("endpoint", endpoint)
    .eq("user_id", userId)
    .maybeSingle();
  if (error)
    return NextResponse.json(
      { error: "Não foi possível consultar a assinatura." },
      { status: 503 },
    );
  return NextResponse.json(
    { owned: Boolean(data) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
