import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { LEASE_MS, MAX_DELIVERIES_PER_TICK, RETRY_DELAYS_MS, runPushTick } from "../src/cron/push-worker";
import { cronJobs } from "../src/cron/schedule";
import { EXPO_PUSH_URL } from "../src/push/expo-push";
import { cancelReminders, enqueuePush, purgePushHistory, scheduleReminders } from "../src/push/store";
import { createHarness, type OutboundCall } from "./harness";
import { decryptWithNode, receiver } from "./web-push-receiver";

type Harness = ReturnType<typeof createHarness>;

const ANA = "11111111-1111-4111-8111-111111111111";
const BRUNO = "22222222-2222-4222-8222-222222222222";
const MEETING = "44444444-4444-4444-8444-444444444444";
const CLUB = "55555555-5555-4555-8555-555555555555";
const message = { title: "Novo jogo", body: "Hades entrou na votação", url: "/c/clube/ranking", tag: "club:1:game" };
const ANA_TOKEN = "ExponentPushToken[ana-token-0123456789]";

function rows(h: Harness, sql: string, ...params: (string | number)[]) {
  return h.sqlite.prepare(sql).all(...params).map((row) => ({ ...row }));
}

function addWebSubscription(h: Harness, userId: string, endpoint = `https://fcm.googleapis.com/fcm/send/${userId}`) {
  const target = receiver();
  h.sqlite
    .prepare("INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0)")
    .run(`sub-${userId}`, userId, endpoint, target.subscription.p256dh, target.subscription.auth);
  return target;
}

function addInstallation(h: Harness, userId: string, token = ANA_TOKEN) {
  h.sqlite
    .prepare(
      "INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at) VALUES (?, ?, ?, ?, 'ios', 0, 0)",
    )
    .run(`inst-${userId}`, userId, `installation-${userId}`, token);
}

const enqueue = (h: Harness, eventKey: string, userIds: string[], channels: ("web" | "expo")[] = ["web", "expo"]) =>
  enqueuePush(h.env.OPS_DB, { eventKey, message, userIds, channels }, h.now());

const tick = (h: Harness, maxDeliveries?: number) => runPushTick(h.env, { fetch: h.fetch, maxDeliveries }, h.now());

function expoReplies(h: Harness, ticket: (token: string) => unknown) {
  h.outbound.respond = (call: OutboundCall) => {
    if (call.url !== EXPO_PUSH_URL) return new Response(null, { status: 201 });
    const sent = JSON.parse(String(call.init.body)) as { to: string }[];
    return Response.json({ data: sent.map(({ to }) => ticket(to)) });
  };
}

describe("push worker tick", () => {
  it("makes no outbound request and a single D1 round trip when nothing is due", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await scheduleReminders(
      h.env.OPS_DB,
      { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: h.now() + 60_000, message },
      h.now(),
    );
    const before = h.roundTrips.count;
    assert.deepEqual(await tick(h), { reminders: 0, claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.equal(h.roundTrips.count - before, 1);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("turns due meeting reminders into Web Push and Expo deliveries the subscriber can decrypt", async () => {
    const h = createHarness();
    const ana = addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    expoReplies(h, () => ({ status: "ok", id: "ticket-1" }));
    const reminder = { title: "Reunião amanhã", body: "Às 20h no Discord", url: "/c/clube/reunioes" };
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA, BRUNO], remindAt: h.now() + 60_000, message: reminder }, h.now());
    h.advance(60_000);

    assert.deepEqual(await tick(h), { reminders: 2, claimed: 2, sent: 2, retried: 0, failed: 0, dead: 0 });
    const tag = `club:${CLUB}:meeting:${MEETING}`;
    const web = h.outbound.calls.find((call) => call.url === `https://fcm.googleapis.com/fcm/send/${ANA}`);
    assert.ok(web);
    const headers = web.init.headers as Record<string, string>;
    assert.equal(headers["content-encoding"], "aes128gcm");
    assert.match(headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    assert.deepEqual(JSON.parse(decryptWithNode(web.init.body as Uint8Array, ana.keys, ana.auth).toString("utf8")), { ...reminder, tag });
    const expo = h.outbound.calls.find((call) => call.url === EXPO_PUSH_URL);
    assert.equal(expo?.init.redirect, "manual");
    assert.deepEqual(JSON.parse(String(expo?.init.body)), [
      { to: ANA_TOKEN, title: reminder.title, body: reminder.body, sound: "default", channelId: "default", data: { url: reminder.url, tag } },
    ]);
    assert.deepEqual(rows(h, "SELECT status, attempts, sent_at FROM push_outbox"), [
      { status: "sent", attempts: 1, sent_at: h.now() },
      { status: "sent", attempts: 1, sent_at: h.now() },
    ]);
    assert.equal(rows(h, "SELECT id FROM meeting_reminders WHERE sent_at IS NULL").length, 0);

    h.outbound.calls.length = 0;
    assert.equal((await tick(h)).claimed, 0);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("drops a reminder's queued deliveries when the meeting is canceled", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: h.now(), message }, h.now());
    h.outbound.respond = () => new Response(null, { status: 503 });
    await tick(h);
    const response = await h.request(`/v1/push/reminders/${MEETING}`, { method: "DELETE", headers: { authorization: `Bearer ${h.env.PUSH_ENQUEUE_SECRET}` } });
    assert.deepEqual(await response.json(), { canceled: 0, dropped: 1 });
    h.advance(RETRY_DELAYS_MS[0]);
    h.outbound.calls.length = 0;
    assert.equal((await tick(h)).claimed, 0);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("never sends a reminder canceled while its delivery is leased, even when that attempt fails transiently", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: h.now(), message }, h.now());
    let release: (response: Response) => void = () => {};
    const stalledResponse = new Promise<Response>((resolve) => (release = resolve));
    h.outbound.respond = () => stalledResponse;
    const stalled = tick(h);
    while (!h.outbound.calls.length) await new Promise((resolve) => setImmediate(resolve));

    const response = await h.request(`/v1/push/reminders/${MEETING}`, { method: "DELETE", headers: { authorization: `Bearer ${h.env.PUSH_ENQUEUE_SECRET}` } });
    assert.deepEqual(await response.json(), { canceled: 0, dropped: 1 });
    release(new Response(null, { status: 503 }));
    await stalled;
    assert.deepEqual(rows(h, "SELECT status, lease_token FROM push_outbox"), [{ status: "canceled", lease_token: null }]);

    h.advance(LEASE_MS + RETRY_DELAYS_MS[0]);
    h.outbound.calls.length = 0;
    h.outbound.respond = () => new Response(null, { status: 201 });
    assert.equal((await tick(h)).claimed, 0);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("drops the earlier reminder's queued retry when the meeting is rescheduled", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: h.now(), message }, h.now());
    h.outbound.respond = () => new Response(null, { status: 503 });
    assert.equal((await tick(h)).retried, 1);

    const later = h.now() + 60 * 60_000;
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: later, message }, h.now());
    h.outbound.respond = () => new Response(null, { status: 201 });
    h.advance(RETRY_DELAYS_MS[0]);
    assert.equal((await tick(h)).claimed, 0);
    h.advance(later - h.now());
    assert.deepEqual(await tick(h), { reminders: 1, claimed: 1, sent: 1, retried: 0, failed: 0, dead: 0 });
    assert.equal(h.outbound.calls.length, 2);
  });

  for (const channel of ["web", "expo"] as const) {
    it(`keeps the ${channel} target when a tick that lost its lease hears it is gone after another tick delivered`, async () => {
      const h = createHarness();
      if (channel === "web") addWebSubscription(h, ANA);
      else addInstallation(h, ANA);
      await enqueue(h, "club:1:game", [ANA], [channel]);
      const gone =
        channel === "web" ? new Response(null, { status: 410 }) : Response.json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] });
      const delivered = channel === "web" ? new Response(null, { status: 201 }) : Response.json({ data: [{ status: "ok", id: "t" }] });
      let release: (response: Response) => void = () => {};
      const stalledResponse = new Promise<Response>((resolve) => (release = resolve));
      h.outbound.respond = () => (h.outbound.calls.length === 1 ? stalledResponse : delivered);

      const stalled = tick(h);
      while (!h.outbound.calls.length) await new Promise((resolve) => setImmediate(resolve));
      h.advance(LEASE_MS);
      assert.equal((await tick(h)).sent, 1);
      release(gone);
      await stalled;

      assert.deepEqual(rows(h, "SELECT status, last_error FROM push_outbox"), [{ status: "sent", last_error: null }]);
      const table = channel === "web" ? "push_subscriptions" : "native_push_installations";
      assert.deepEqual(rows(h, `SELECT disabled_at FROM ${table}`), [{ disabled_at: null }]);
    });
  }

  it("never lets two overlapping ticks deliver the same row, and reclaims a lease that expired", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await enqueue(h, "club:1:game", [ANA], ["web"]);
    let release: (response: Response) => void = () => {};
    const stalledResponse = new Promise<Response>((resolve) => (release = resolve));
    h.outbound.respond = () => (h.outbound.calls.length === 1 ? stalledResponse : new Response(null, { status: 201 }));

    const stalled = tick(h);
    while (!h.outbound.calls.length) await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(await tick(h), { reminders: 0, claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.equal(h.outbound.calls.length, 1);

    h.advance(LEASE_MS);
    assert.equal((await tick(h)).sent, 1);
    assert.equal(h.outbound.calls.length, 2);

    release(new Response(null, { status: 503 }));
    await stalled;
    assert.deepEqual(rows(h, "SELECT status, attempts, lease_token FROM push_outbox"), [{ status: "sent", attempts: 2, lease_token: null }]);
  });

  it("retries transient failures after 1 min, 5 min, 30 min and 2 h, then marks the row dead", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await enqueue(h, "club:1:game", [ANA], ["web"]);
    h.outbound.respond = () => new Response(null, { status: 503 });

    const delays: number[] = [];
    for (const delay of RETRY_DELAYS_MS) {
      assert.equal((await tick(h)).retried, 1);
      const [row] = rows(h, "SELECT status, next_attempt_at, last_error FROM push_outbox");
      assert.equal(row.status, "pending");
      assert.equal(row.last_error, "http_503");
      delays.push((row.next_attempt_at as number) - h.now());
      h.advance(delay - 1);
      assert.equal((await tick(h)).claimed, 0);
      h.advance(1);
    }
    assert.deepEqual(delays, [60_000, 300_000, 1_800_000, 7_200_000]);
    assert.equal((await tick(h)).dead, 1);
    assert.deepEqual(rows(h, "SELECT status, attempts, last_error FROM push_outbox"), [{ status: "dead", attempts: 5, last_error: "http_503" }]);
    assert.equal(h.outbound.calls.length, 5);
    h.advance(24 * 60 * 60_000);
    assert.equal((await tick(h)).claimed, 0);
  });

  it("treats a network error and Expo rate limiting as transient", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    await enqueue(h, "club:1:game", [ANA]);
    h.outbound.respond = (call) => {
      if (call.url === EXPO_PUSH_URL) return Response.json({ data: [{ status: "error", details: { error: "MessageRateExceeded" } }] });
      throw new TypeError("fetch failed");
    };
    assert.equal((await tick(h)).retried, 2);
    assert.deepEqual(rows(h, "SELECT channel, last_error FROM push_outbox ORDER BY channel"), [
      { channel: "expo", last_error: "MessageRateExceeded" },
      { channel: "web", last_error: "network" },
    ]);
  });

  for (const status of [404, 410]) {
    it(`disables a Web Push subscription answered with ${status} and never retries it`, async () => {
      const h = createHarness();
      addWebSubscription(h, ANA);
      await enqueue(h, "club:1:game", [ANA], ["web"]);
      h.outbound.respond = () => new Response(null, { status });
      assert.equal((await tick(h)).dead, 1);
      assert.deepEqual(rows(h, "SELECT status, attempts, last_error FROM push_outbox"), [{ status: "dead", attempts: 1, last_error: `http_${status}` }]);
      assert.deepEqual(rows(h, "SELECT disabled_at FROM push_subscriptions"), [{ disabled_at: h.now() }]);
      await enqueue(h, "club:1:other", [ANA], ["web"]);
      h.advance(24 * 60 * 60_000);
      assert.equal((await tick(h)).claimed, 0);
      assert.equal(h.outbound.calls.length, 1);
    });
  }

  it("disables an Expo installation reported DeviceNotRegistered and never retries it", async () => {
    const h = createHarness();
    addInstallation(h, ANA);
    addInstallation(h, BRUNO, "ExpoPushToken[bruno-token-0123456789]");
    expoReplies(h, (to) => (to === ANA_TOKEN ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: "t" }));
    await enqueue(h, "club:1:game", [ANA, BRUNO], ["expo"]);
    assert.deepEqual(await tick(h), { reminders: 0, claimed: 2, sent: 1, retried: 0, failed: 0, dead: 1 });
    assert.equal(h.outbound.calls.length, 1);
    assert.deepEqual(rows(h, "SELECT user_id, disabled_at FROM native_push_installations ORDER BY user_id"), [
      { user_id: ANA, disabled_at: h.now() },
      { user_id: BRUNO, disabled_at: null },
    ]);
    assert.deepEqual(rows(h, "SELECT user_id, status, attempts, last_error FROM push_outbox ORDER BY user_id"), [
      { user_id: ANA, status: "dead", attempts: 1, last_error: "DeviceNotRegistered" },
      { user_id: BRUNO, status: "sent", attempts: 1, last_error: null },
    ]);
  });

  it("refuses at delivery time an endpoint that slipped past subscribe validation", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA, "https://169.254.169.254/latest/meta-data");
    await enqueue(h, "club:1:game", [ANA], ["web"]);
    assert.equal((await tick(h)).dead, 1);
    assert.equal(h.outbound.calls.length, 0);
    assert.deepEqual(rows(h, "SELECT last_error FROM push_outbox"), [{ last_error: "endpoint_rejected" }]);
    assert.deepEqual(rows(h, "SELECT disabled_at FROM push_subscriptions"), [{ disabled_at: h.now() }]);
  });

  it("drops deliveries whose target was disabled or moved to another member before the tick", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    await enqueue(h, "club:1:game", [ANA]);
    h.sqlite.prepare("UPDATE push_subscriptions SET user_id = ?").run(BRUNO);
    h.sqlite.prepare("UPDATE native_push_installations SET disabled_at = 1").run();
    assert.equal((await tick(h)).dead, 2);
    assert.equal(h.outbound.calls.length, 0);
    assert.deepEqual(rows(h, "SELECT user_id, disabled_at FROM push_subscriptions"), [{ user_id: BRUNO, disabled_at: null }]);
  });

  it(`claims at most ${MAX_DELIVERIES_PER_TICK} deliveries per tick even when 25 are due`, async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    for (let event = 0; event < 25; event += 1) await enqueue(h, `club:1:event-${event}`, [ANA], ["web"]);
    assert.equal((await tick(h)).claimed, MAX_DELIVERIES_PER_TICK);
    assert.equal(h.outbound.calls.length, MAX_DELIVERIES_PER_TICK);
    assert.deepEqual(rows(h, "SELECT status, count(*) AS n FROM push_outbox GROUP BY status ORDER BY status"), [
      { status: "pending", n: 15 },
      { status: "sent", n: 10 },
    ]);
    assert.equal((await tick(h)).claimed, 10);
    assert.equal((await tick(h)).claimed, 5);
    assert.equal(h.outbound.calls.length, 25);
  });

  it("sends every Expo delivery of a tick in one request", async () => {
    const h = createHarness();
    addInstallation(h, ANA);
    expoReplies(h, () => ({ status: "ok", id: "t" }));
    for (let event = 0; event < 25; event += 1) await enqueue(h, `club:1:event-${event}`, [ANA], ["expo"]);
    assert.equal((await tick(h)).sent, 10);
    assert.equal(h.outbound.calls.length, 1);
  });
});

describe("hourly cleanup", () => {
  it("purges delivery history older than seven days and keeps pending and recent rows", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await enqueue(h, "old", [ANA], ["web"]);
    await tick(h);
    h.advance(7 * 24 * 60 * 60_000);
    await enqueue(h, "recent", [ANA], ["web"]);
    await tick(h);
    await enqueue(h, "pending", [ANA], ["web"]);
    await purgePushHistory(h.env.OPS_DB, h.now());
    assert.deepEqual(rows(h, "SELECT status FROM push_outbox ORDER BY status"), [{ status: "pending" }, { status: "sent" }]);
  });
});

describe("hourly cleanup indexes", () => {
  it("purges canceled deliveries with the rest of the history", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await scheduleReminders(h.env.OPS_DB, { meetingId: MEETING, clubId: CLUB, userIds: [ANA], remindAt: h.now(), message }, h.now());
    h.outbound.respond = () => new Response(null, { status: 503 });
    await tick(h);
    assert.deepEqual(await cancelReminders(h.env.OPS_DB, MEETING, h.now()), { canceled: 0, dropped: 1 });
    h.advance(7 * 24 * 60 * 60_000);
    await purgePushHistory(h.env.OPS_DB, h.now());
    assert.equal(rows(h, "SELECT id FROM push_outbox").length + rows(h, "SELECT id FROM meeting_reminders").length, 0);
  });

  it("reaches every row it purges through an index", async () => {
    const h = createHarness();
    const statements: { sql: string; params: (string | number)[] }[] = [];
    const db = {
      prepare: (sql: string) => h.env.OPS_DB.prepare(sql),
      batch: (list: D1PreparedStatement[]) => {
        statements.push(...(list as unknown as typeof statements));
        return h.env.OPS_DB.batch(list);
      },
    } as unknown as D1Database;
    await purgePushHistory(db, h.now());
    assert.equal(statements.length, 5);
    for (const { sql, params } of statements) {
      const plan = h.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params).map((row) => String(row.detail));
      assert.ok(plan.every((detail) => !detail.startsWith("SCAN ")), `${sql}\n${plan.join("\n")}`);
    }
  });
});

describe("cron triggers", () => {
  const wrangler = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")) as { triggers: { crons: string[] } };

  it("has a job for every cron in wrangler.jsonc and no other", () => {
    assert.deepEqual(Object.keys(cronJobs(fetch)).sort(), [...wrangler.triggers.crons].sort());
  });

  it("skips the trending refresh when TRENDING_CRON_URL is unset and calls it with its secret when set", async () => {
    const h = createHarness();
    const trending = cronJobs(h.fetch)["0 6 * * *"];
    assert.equal(await trending(h.env, h.now()), "skipped");
    assert.equal(h.outbound.calls.length, 0);

    Object.assign(h.env, { TRENDING_CRON_URL: "https://clubedojogo.test/api/explore/trending", TRENDING_CRON_SECRET: "cron-secret" });
    h.outbound.respond = () => new Response(null, { status: 200 });
    assert.equal(await trending(h.env, h.now()), "refreshed");
    assert.equal(h.outbound.calls[0].url, "https://clubedojogo.test/api/explore/trending");
    assert.deepEqual(h.outbound.calls[0].init.headers, { authorization: "Bearer cron-secret" });

    h.outbound.respond = () => new Response(null, { status: 500 });
    await assert.rejects(trending(h.env, h.now()), /HTTP 500/);
  });

  it("refuses a trending URL on a loopback, private or credentialed host without calling it", async () => {
    const h = createHarness();
    const trending = cronJobs(h.fetch)["0 6 * * *"];
    for (const url of [
      "http://clubedojogo.test/api/explore/trending",
      "https://127.0.0.1/api/explore/trending",
      "https://localhost/api/explore/trending",
      "https://[::1]/api/explore/trending",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.8/trending",
      "https://printer.local/trending",
      "https://api.internal/trending",
      "https://user:pass@clubedojogo.test/trending",
      "https://clubedojogo.test:8443/trending",
    ]) {
      Object.assign(h.env, { TRENDING_CRON_URL: url, TRENDING_CRON_SECRET: "cron-secret" });
      await assert.rejects(trending(h.env, h.now()), /TRENDING_CRON_URL/, url);
    }
    assert.equal(h.outbound.calls.length, 0);
  });
});
