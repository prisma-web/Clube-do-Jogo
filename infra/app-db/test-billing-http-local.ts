import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
const secret = "whsec_local_fixture_not_a_provider_credential";
const db = new pg.Client({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:54382/postgres",
});
await db.connect();
async function send(event: unknown, tampered = false) {
  const body = JSON.stringify(event),
    timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return fetch("http://127.0.0.1:43122/api/billing/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "stripe-signature": `t=${timestamp},v1=${signature}`,
    },
    body: tampered ? body + " " : body,
  });
}
try {
  const id = randomUUID(),
    buyer = (
      await db.query("SELECT id FROM auth.users ORDER BY created_at LIMIT 1")
    ).rows[0]?.id;
  assert.ok(buyer);
  await db.query(
    "INSERT INTO clubs(id,name,slug,created_by) VALUES($1,$2,$3,$4)",
    [id, "Billing HTTP fixture", `bill-${id}`, buyer],
  );
  await db.query(
    "INSERT INTO club_memberships(club_id,user_id,role) VALUES($1,$2,'owner')",
    [id, buyer],
  );
  await db.query("INSERT INTO club_settings(club_id) VALUES($1)", [id]);
  const order = async () =>
    (
      await db.query(
        "INSERT INTO checkout_orders(club_id,buyer_id,product,theme_id,amount_cents) VALUES($1,$2,'theme','deluxe',300) RETURNING id",
        [id, buyer],
      )
    ).rows[0].id;
  const first = await order();
  const paid = {
    id: `evt_local_${randomUUID().replaceAll("-", "")}`,
    type: "checkout.session.completed",
    data: {
      object: {
        payment_status: "paid",
        amount_total: 300,
        currency: "brl",
        metadata: { order_id: first },
      },
    },
  };
  assert.equal((await send(paid, true)).status, 400);
  assert.equal((await send(null)).status, 400);
  assert.equal(
    (await db.query("SELECT 1 FROM club_theme_licenses WHERE club_id=$1", [id]))
      .rowCount,
    0,
  );
  const replies = await Promise.all([send(paid), send(paid)]);
  for (const response of replies)
    assert.equal(response.status, 200, await response.text());
  assert.equal(
    (
      await db.query("SELECT 1 FROM billing_webhook_events WHERE id=$1", [
        paid.id,
      ])
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM club_theme_licenses WHERE club_id=$1 AND revoked_at IS NULL",
        [id],
      )
    ).rowCount,
    1,
  );
  const refund = {
    id: `evt_local_refund_${randomUUID().replaceAll("-", "")}`,
    type: "charge.refunded",
    data: {
      object: {
        amount: 300,
        amount_refunded: 300,
        refunded: true,
        currency: "brl",
        metadata: { order_id: first },
      },
    },
  };
  const partial = {
    ...refund,
    id: `evt_local_partial_${randomUUID().replaceAll("-", "")}`,
    data: {
      object: { ...refund.data.object, amount_refunded: 100, refunded: false },
    },
  };
  assert.equal((await send(partial)).status, 200);
  assert.equal((await send(partial)).status, 200);
  assert.equal(
    (
      await db.query("SELECT 1 FROM billing_manual_reviews WHERE event_id=$1", [
        partial.id,
      ])
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM club_theme_licenses WHERE club_id=$1 AND revoked_at IS NULL",
        [id],
      )
    ).rowCount,
    1,
  );
  assert.equal((await send(refund)).status, 200);
  const second = await order();
  assert.equal(
    (
      await send({
        ...paid,
        id: `evt_local_repurchase_${randomUUID().replaceAll("-", "")}`,
        data: {
          object: { ...paid.data.object, metadata: { order_id: second } },
        },
      })
    ).status,
    200,
  );
  await db.query(
    "UPDATE club_settings SET active_theme='deluxe' WHERE club_id=$1",
    [id],
  );
  assert.equal(
    (
      await send({
        ...refund,
        id: `evt_local_late_${randomUUID().replaceAll("-", "")}`,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await db.query(
        "SELECT active_theme FROM club_settings WHERE club_id=$1",
        [id],
      )
    ).rows[0].active_theme,
    "deluxe",
  );
  assert.equal(
    (
      await db.query(
        "SELECT order_id FROM club_theme_licenses WHERE club_id=$1 AND revoked_at IS NULL",
        [id],
      )
    ).rows[0].order_id,
    second,
  );
  console.log(
    JSON.stringify({
      event: "billing_http_verified",
      signedRequests: true,
      tamperingRejected: true,
      duplicateIdempotent: true,
      refundReacquisitionPreserved: true,
      providerRequests: 0,
    }),
  );
} finally {
  await db.end();
}
