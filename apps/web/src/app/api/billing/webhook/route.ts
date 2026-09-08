import { verifyStripeSignature } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const admin = createAdminClient();
  if (!secret || !admin)
    return Response.json({ error: "Unavailable" }, { status: 503 });
  const body = await request.text();
  if (
    body.length > 1_000_000 ||
    !verifyStripeSignature(
      body,
      request.headers.get("stripe-signature") || "",
      secret,
    )
  )
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid event" }, { status: 400 });
  }
  if (
    !event ||
    typeof event !== "object" ||
    typeof event.id !== "string" ||
    !/^evt_[A-Za-z0-9_]{1,250}$/.test(event.id) ||
    typeof event.type !== "string" ||
    !event.data?.object ||
    typeof event.data.object !== "object"
  )
    return Response.json({ error: "Invalid event" }, { status: 400 });
  const object = event.data?.object;
  let state: string | undefined;
  let amount = object?.amount_total ?? object?.amount;
  if (
    (event.type === "checkout.session.completed" &&
      object.payment_status === "paid") ||
    event.type === "checkout.session.async_payment_succeeded"
  )
    state = "paid";
  if (event.type === "checkout.session.expired") state = "expired";
  if (event.type === "checkout.session.async_payment_failed") state = "failed";
  if (event.type === "charge.refunded") state = "refunded";
  if (event.type === "charge.dispute.created") state = "disputed";
  let orderId = object?.metadata?.order_id;
  if (state === "disputed" && process.env.STRIPE_SECRET_KEY && object.charge) {
    const r = await fetch(
      `https://api.stripe.com/v1/charges/${encodeURIComponent(object.charge)}`,
      {
        headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!r.ok)
      return Response.json({ error: "Charge unavailable" }, { status: 503 });
    const charge = await r.json();
    orderId = charge.metadata?.order_id;
    amount = charge.amount;
  }
  if (!state) return Response.json({ received: true });
  if (
    object?.currency !== "brl" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    return Response.json(
      { error: "Currency or amount mismatch" },
      { status: 400 },
    );
  if (!orderId)
    return Response.json({ error: "Order metadata missing" }, { status: 400 });
  if (
    typeof orderId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      orderId,
    )
  )
    return Response.json({ error: "Invalid order metadata" }, { status: 400 });
  if (
    event.type === "charge.refunded" &&
    (object.refunded !== true || object.amount_refunded !== amount)
  ) {
    if (
      !Number.isSafeInteger(object.amount_refunded) ||
      object.amount_refunded <= 0 ||
      object.amount_refunded > amount
    )
      return Response.json({ error: "Invalid refund amount" }, { status: 400 });
    const { data: order, error: orderError } = await admin
      .from("checkout_orders")
      .select("amount_cents")
      .eq("id", orderId)
      .single();
    if (orderError)
      return Response.json({ error: "Order unavailable" }, { status: 503 });
    if (order.amount_cents !== amount)
      return Response.json({ error: "Order amount mismatch" }, { status: 400 });
    // A partial refund is not permission to revoke the entire gift; policy requires operator review.
    const { error } = await admin.from("billing_manual_reviews").upsert(
      {
        event_id: event.id,
        order_id: orderId,
        reason: "partial_refund",
        payload: {
          amount_cents: amount,
          refunded_cents: object.amount_refunded,
          currency: "brl",
        },
      },
      { onConflict: "event_id", ignoreDuplicates: true },
    );
    return Response.json(
      error
        ? { error: "Review queue unavailable" }
        : { received: true, manualReview: true },
      { status: error ? 503 : 200 },
    );
  }
  const { error } = await admin.rpc("fulfill_order", {
    event_id: event.id,
    target_order: orderId,
    event_type: state,
    paid_amount: amount,
  });
  if (error)
    return Response.json({ error: "Processing failed" }, { status: 503 });
  return Response.json({ received: true });
}
