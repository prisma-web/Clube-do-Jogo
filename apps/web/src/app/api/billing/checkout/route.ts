import { createClient } from "@/lib/supabase/server";
import { requestUserId } from "@/lib/request-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerSiteUrl } from "@/lib/site-url";
import { uuidPattern } from "@clube/catalog-contracts";
export async function POST(request: Request) {
  const db = await createClient();
  // The proxy already verified the token and ran api_gate (session_assured, MFA, rate limit).
  const userId = await requestUserId(db);
  if (!userId)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  const secret = process.env.STRIPE_SECRET_KEY;
  const admin = createAdminClient();
  if (!secret || !admin || process.env.BILLING_ENABLED !== "true")
    return Response.json(
      { error: "Compras ainda não estão disponíveis." },
      { status: 503 },
    );
  let body: {
    clubId?: string;
    product?: string;
    themeId?: string;
    months?: number;
    requestId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (!body.requestId || !uuidPattern.test(body.requestId))
    return Response.json(
      { error: "Identificador de compra inválido." },
      { status: 400 },
    );
  const { data: member } = await db
    .from("club_memberships")
    .select("club_id")
    .eq("club_id", body.clubId || "")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (!member)
    return Response.json(
      { error: "Entre no clube antes de presentear." },
      { status: 403 },
    );
  let amount = 0;
  let label = "";
  if (body.product === "theme") {
    const { data: theme } = await db
      .from("theme_catalog")
      .select("*")
      .eq("id", body.themeId || "")
      .eq("active", true)
      .maybeSingle();
    if (!theme)
      return Response.json({ error: "Tema indisponível." }, { status: 400 });
    const { data: owned } = await db
      .from("club_theme_licenses")
      .select("theme_id")
      .eq("club_id", member.club_id)
      .eq("theme_id", theme.id)
      .is("revoked_at", null)
      .maybeSingle();
    if (owned)
      return Response.json(
        { error: "O clube já possui este tema." },
        { status: 409 },
      );
    amount = theme.price_cents;
    label = theme.name;
  } else if (
    body.product === "premium" &&
    [1, 3, 6, 12].includes(body.months || 0)
  ) {
    amount = Number(process.env[`PREMIUM_${body.months}_MONTHS_CENTS`]);
    label = `Premium por ${body.months} meses`;
  } else return Response.json({ error: "Produto inválido." }, { status: 400 });
  if (!Number.isSafeInteger(amount) || amount <= 0)
    return Response.json(
      { error: "Preço ainda não configurado." },
      { status: 503 },
    );
  const values = {
    id: body.requestId,
    club_id: member.club_id,
    buyer_id: userId,
    product: body.product,
    theme_id: body.product === "theme" ? body.themeId : null,
    months: body.product === "premium" ? body.months : null,
    amount_cents: amount,
  };
  const { data: existing } = await admin
    .from("checkout_orders")
    .select("*")
    .eq("id", body.requestId)
    .maybeSingle();
  if (
    existing &&
    Object.entries(values).some(([key, value]) => (existing as Record<string, unknown>)[key] !== value)
  )
    return Response.json(
      { error: "Esta solicitação já está associada a outra compra." },
      { status: 409 },
    );
  if (existing && existing.status !== "pending")
    return Response.json(
      { error: "Esta compra já foi processada. Consulte seu histórico." },
      { status: 409 },
    );
  if (
    existing &&
    !existing.provider_session &&
    Date.parse(existing.created_at) < Date.now() - 23 * 3600000
  )
    return Response.json(
      {
        error:
          "Esta compra precisa de conciliação antes de uma nova tentativa. Guarde o identificador no histórico.",
      },
      { status: 409 },
    );
  if (existing?.provider_session) {
    try {
      const response = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(existing.provider_session)}`,
        {
          headers: { Authorization: `Bearer ${secret}` },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok) throw new Error("provider_unavailable");
      const session = await response.json();
      if (
        session.metadata?.order_id !== existing.id ||
        session.amount_total !== existing.amount_cents ||
        session.currency !== "brl"
      )
        throw new Error("session_mismatch");
      if (session.status === "expired") {
        await admin
          .from("checkout_orders")
          .update({ status: "expired" })
          .eq("id", existing.id)
          .eq("status", "pending");
        return Response.json(
          { error: "A sessão expirou. Inicie uma nova compra." },
          { status: 409 },
        );
      }
      if (session.status !== "open")
        return Response.json(
          {
            error:
              "Pagamento em processamento. Aguarde a atualização do histórico.",
          },
          { status: 409 },
        );
      const target = new URL(session.url);
      if (
        target.protocol !== "https:" ||
        target.hostname !== "checkout.stripe.com"
      )
        throw new Error("session_url");
      return Response.json({ url: target.href });
    } catch {
      return Response.json(
        { error: "Não foi possível recuperar a sessão. Tente novamente." },
        { status: 503 },
      );
    }
  }
  const created = existing
    ? { data: existing, error: null }
    : await admin.from("checkout_orders").insert(values).select("id").single();
  const order = created.data;
  if (created.error || !order)
    return Response.json(
      {
        error:
          created.error?.code === "23505"
            ? "Já existe uma compra deste tema em andamento."
            : "Não foi possível iniciar a compra.",
      },
      { status: created.error?.code === "23505" ? 409 : 500 },
    );
  const origin = getServerSiteUrl(new URL(request.url).origin);
  const payload = new URLSearchParams({
    mode: "payment",
    success_url: `${origin}/clubes?purchase=pending`,
    cancel_url: `${origin}/clubes`,
    client_reference_id: order.id,
    "metadata[order_id]": order.id,
    "payment_intent_data[metadata][order_id]": order.id,
    "line_items[0][price_data][currency]": "brl",
    "line_items[0][price_data][unit_amount]": String(amount),
    "line_items[0][price_data][product_data][name]": label,
    "line_items[0][quantity]": "1",
  });
  try {
    const response = await fetch(
      "https://api.stripe.com/v1/checkout/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": order.id,
        },
        body: payload,
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok)
      return Response.json(
        { error: "Pagamento indisponível. Tente novamente." },
        { status: 502 },
      );
    const session = await response.json();
    const stored = await admin
      .from("checkout_orders")
      .update({ provider_session: session.id })
      .eq("id", order.id);
    if (stored.error)
      return Response.json(
        { error: "Não foi possível confirmar a sessão. Tente novamente." },
        { status: 503 },
      );
    if (
      typeof session.url !== "string" ||
      new URL(session.url).hostname !== "checkout.stripe.com"
    )
      return Response.json({ error: "Sessão inválida." }, { status: 502 });
    return Response.json({ url: session.url });
  } catch {
    return Response.json(
      {
        error:
          "Pagamento temporariamente indisponível. Tente novamente com a mesma solicitação.",
      },
      { status: 503 },
    );
  }
}
