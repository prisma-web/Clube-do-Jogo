import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";

export const POST = identityRoute(async function POST(request: Request) {
  const supabase = await createClient();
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
});
