import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkExpoReceipts, RECEIPT_DELAY_MS, RECEIPT_TTL_MS } from "../src/cron/push-receipts";
import { runPushTick } from "../src/cron/push-worker";
import { cronJobs } from "../src/cron/schedule";
import { EXPO_PUSH_URL, EXPO_RECEIPTS_URL } from "../src/push/expo-push";
import { queuePushes, registerInstallation } from "../src/push/store";
import { createHarness, type OutboundCall } from "./harness";

type Harness = ReturnType<typeof createHarness>;

const ANA = "11111111-1111-4111-8111-111111111111";
const BRUNO = "22222222-2222-4222-8222-222222222222";
const tokenOf = (userId: string) => `ExponentPushToken[${userId.slice(0, 8)}-token-0123]`;
const message = { title: "Reunião amanhã", body: "Às 20h", url: "/c/clube/reunioes", tag: "club:1:meeting_reminder:1" };

function rows(h: Harness, sql: string, ...params: (string | number)[]) {
  return h.sqlite.prepare(sql).all(...params).map((row) => ({ ...row }));
}

function addInstallation(h: Harness, userId: string) {
  h.sqlite
    .prepare(
      "INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at) VALUES (?, ?, ?, ?, 'android', 0, 0)",
    )
    .run(`inst-${userId}`, userId, `installation-${userId}`, tokenOf(userId));
}

type Receipts = Record<string, unknown> | ((ids: string[]) => Response);

function expo(h: Harness, receipts: Receipts = {}) {
  h.outbound.respond = (call: OutboundCall) => {
    if (call.url === EXPO_PUSH_URL) {
      const sent = JSON.parse(String(call.init.body)) as { to: string }[];
      return Response.json({ data: sent.map(({ to }) => ({ status: "ok", id: `ticket-${to}` })) });
    }
    if (call.url === EXPO_RECEIPTS_URL) {
      const { ids } = JSON.parse(String(call.init.body)) as { ids: string[] };
      if (typeof receipts === "function") return receipts(ids);
      return Response.json({ data: Object.fromEntries(ids.filter((id) => id in receipts).map((id) => [id, receipts[id]])) });
    }
    return new Response(null, { status: 201 });
  };
}

async function sendTo(h: Harness, ...userIds: string[]) {
  for (const userId of userIds) addInstallation(h, userId);
  await queuePushes(h.env.OPS_DB, userIds.map((userId) => ({ eventKey: `user:${userId}`, userId, message, priority: "urgent" as const })), h.now());
  await runPushTick(h.env, { fetch: h.fetch }, h.now);
}

const check = (h: Harness, limit?: number) => checkExpoReceipts(h.env, { fetch: h.fetch, limit }, h.now);
const receiptCalls = (h: Harness) => h.outbound.calls.filter((call) => call.url === EXPO_RECEIPTS_URL);
const outbox = (h: Harness) => rows(h, "SELECT user_id, status, last_error, delivered_at FROM push_outbox ORDER BY user_id");
const disabled = (h: Harness) => rows(h, "SELECT user_id FROM native_push_installations WHERE disabled_at IS NOT NULL ORDER BY user_id");

describe("Expo push receipts", () => {
  it("records each Expo ticket with the token it was sent to", async () => {
    const h = createHarness();
    expo(h);
    await sendTo(h, ANA);
    assert.deepEqual(rows(h, "SELECT status, expo_ticket_id, expo_push_token FROM push_outbox"), [
      { status: "sent", expo_ticket_id: `ticket-${tokenOf(ANA)}`, expo_push_token: tokenOf(ANA) },
    ]);
  });

  it("asks for nothing and makes one D1 round trip while no receipt is due", async () => {
    const h = createHarness();
    expo(h);
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS - 1);
    const before = h.roundTrips.count;
    assert.deepEqual(await check(h), { checked: 0, delivered: 0, failed: 0, gone: 0, expired: 0 });
    assert.equal(h.roundTrips.count - before, 1);
    assert.equal(receiptCalls(h).length, 0);
  });

  it("marks delivered and failed pushes in one batched request, and checks each only once", async () => {
    const h = createHarness();
    expo(h, {
      [`ticket-${tokenOf(ANA)}`]: { status: "ok" },
      [`ticket-${tokenOf(BRUNO)}`]: { status: "error", message: "bad key", details: { error: "InvalidCredentials" } },
    });
    await sendTo(h, ANA, BRUNO);
    h.advance(RECEIPT_DELAY_MS);
    assert.deepEqual(await check(h), { checked: 2, delivered: 1, failed: 1, gone: 0, expired: 0 });
    assert.equal(receiptCalls(h).length, 1);
    assert.deepEqual(JSON.parse(String(receiptCalls(h)[0].init.body)).ids.sort(), [`ticket-${tokenOf(ANA)}`, `ticket-${tokenOf(BRUNO)}`].sort());
    assert.deepEqual(outbox(h), [
      { user_id: ANA, status: "sent", last_error: null, delivered_at: h.now() },
      { user_id: BRUNO, status: "failed", last_error: "InvalidCredentials", delivered_at: null },
    ]);
    assert.deepEqual(disabled(h), []);

    assert.deepEqual(await check(h), { checked: 0, delivered: 0, failed: 0, gone: 0, expired: 0 });
    assert.equal(receiptCalls(h).length, 1);
  });

  it("disables the device on DeviceNotRegistered, unless it registered another token since", async () => {
    const h = createHarness();
    const gone = { status: "error", details: { error: "DeviceNotRegistered" } };
    expo(h, { [`ticket-${tokenOf(ANA)}`]: gone, [`ticket-${tokenOf(BRUNO)}`]: gone });
    await sendTo(h, ANA, BRUNO);
    const rotated = "ExponentPushToken[bruno-new-token-0123]";
    await registerInstallation(h.env.OPS_DB, { userId: BRUNO, installationId: `installation-${BRUNO}`, expoPushToken: rotated, platform: "android", appVersion: null }, h.now());
    h.advance(RECEIPT_DELAY_MS);

    assert.deepEqual(await check(h), { checked: 2, delivered: 0, failed: 0, gone: 2, expired: 0 });
    assert.deepEqual(
      outbox(h).map(({ user_id, status, last_error }) => ({ user_id, status, last_error })),
      [
        { user_id: ANA, status: "dead", last_error: "DeviceNotRegistered" },
        { user_id: BRUNO, status: "dead", last_error: "DeviceNotRegistered" },
      ],
    );
    assert.deepEqual(disabled(h), [{ user_id: ANA }]);
  });

  it("keeps a device that registered again after the push, even with the same token", async () => {
    const h = createHarness();
    expo(h, { [`ticket-${tokenOf(ANA)}`]: { status: "error", details: { error: "DeviceNotRegistered" } } });
    await sendTo(h, ANA);
    h.advance(60_000);
    await registerInstallation(h.env.OPS_DB, { userId: ANA, installationId: "reinstalled-ana", expoPushToken: tokenOf(ANA), platform: "android", appVersion: null }, h.now());
    h.advance(RECEIPT_DELAY_MS);

    assert.deepEqual(await check(h), { checked: 1, delivered: 0, failed: 0, gone: 1, expired: 0 });
    assert.deepEqual(rows(h, "SELECT installation_id FROM native_push_installations WHERE disabled_at IS NULL"), [{ installation_id: "reinstalled-ana" }]);
  });

  it("keeps a device that registered again while the push was on its way to Expo", async () => {
    const h = createHarness();
    expo(h, { [`ticket-${tokenOf(ANA)}`]: { status: "error", details: { error: "DeviceNotRegistered" } } });
    const answer = h.outbound.respond;
    h.outbound.respond = async (call) => {
      if (call.url === EXPO_PUSH_URL) {
        h.advance(1000);
        await registerInstallation(h.env.OPS_DB, { userId: ANA, installationId: `installation-${ANA}`, expoPushToken: tokenOf(ANA), platform: "android", appVersion: null }, h.now());
        h.advance(2000);
      }
      return answer(call);
    };
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS);
    assert.deepEqual(await check(h), { checked: 1, delivered: 0, failed: 0, gone: 1, expired: 0 });
    assert.deepEqual(disabled(h), []);
  });

  it("finds due receipts by their index and writes verdicts by primary key, whatever the table sizes", async () => {
    const h = createHarness();
    expo(h, { [`ticket-${tokenOf(ANA)}`]: { status: "error", details: { error: "DeviceNotRegistered" } } });
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS);
    const statements = new Set<string>();
    const prepare = h.sqlite.prepare.bind(h.sqlite);
    h.sqlite.prepare = (sql: string) => {
      statements.add(sql);
      return prepare(sql);
    };
    await check(h);
    h.sqlite.prepare = prepare;
    const plans = [...statements].map((sql) => prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((step) => String(step.detail)).join("\n"));
    const planOf = (pattern: RegExp) => plans.filter((plan) => pattern.test(plan)).length;
    assert.equal(plans.length, 3);
    assert.equal(planOf(/SEARCH push_outbox USING INDEX push_outbox_receipts_due \(status=\? AND sent_at<\?\)$/), 1, plans.join("\n\n"));
    assert.equal(planOf(/SCAN v .*\nSEARCH push_outbox USING INDEX sqlite_autoindex_push_outbox_1 \(id=\?\)/), 1, plans.join("\n\n"));
    assert.equal(planOf(/SCAN v .*\nSEARCH n USING INDEX sqlite_autoindex_native_push_installations_1 \(id=\?\)/), 1, plans.join("\n\n"));
  });

  it("waits for a receipt Expo has not produced yet, and gives up on it after a day", async () => {
    const h = createHarness();
    expo(h, {});
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS);
    assert.deepEqual(await check(h), { checked: 1, delivered: 0, failed: 0, gone: 0, expired: 0 });
    assert.deepEqual(outbox(h), [{ user_id: ANA, status: "sent", last_error: null, delivered_at: null }]);

    h.advance(RECEIPT_TTL_MS);
    assert.deepEqual(await check(h), { checked: 1, delivered: 0, failed: 0, gone: 0, expired: 1 });
    assert.deepEqual(outbox(h), [{ user_id: ANA, status: "sent", last_error: "receipt_unavailable", delivered_at: null }]);
    assert.deepEqual(await check(h), { checked: 0, delivered: 0, failed: 0, gone: 0, expired: 0 });
  });

  it("leaves every push untouched when Expo answers with an error", async () => {
    const h = createHarness();
    expo(h, () => new Response("busy", { status: 503 }));
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS);
    await assert.rejects(check(h), /getReceipts answered 503/);
    assert.deepEqual(outbox(h), [{ user_id: ANA, status: "sent", last_error: null, delivered_at: null }]);
  });

  it("asks for at most one batch per check, oldest first, with the access token when set", async () => {
    const h = createHarness();
    h.env.EXPO_ACCESS_TOKEN = "expo-access";
    expo(h, { [`ticket-${tokenOf(ANA)}`]: { status: "ok" }, [`ticket-${tokenOf(BRUNO)}`]: { status: "ok" } });
    await sendTo(h, ANA);
    h.advance(1000);
    await sendTo(h, BRUNO);
    h.advance(RECEIPT_DELAY_MS);
    assert.deepEqual(await check(h, 1), { checked: 1, delivered: 1, failed: 0, gone: 0, expired: 0 });
    const [call] = receiptCalls(h);
    assert.deepEqual(JSON.parse(String(call.init.body)), { ids: [`ticket-${tokenOf(ANA)}`] });
    assert.equal((call.init.headers as Record<string, string>).authorization, "Bearer expo-access");
  });

  it("runs from the hourly cron", async () => {
    const h = createHarness();
    expo(h, { [`ticket-${tokenOf(ANA)}`]: { status: "ok" } });
    await sendTo(h, ANA);
    h.advance(RECEIPT_DELAY_MS);
    await cronJobs(h.fetch)["17 * * * *"](h.env, h.now);
    assert.equal(outbox(h)[0].delivered_at, h.now());
  });
});
