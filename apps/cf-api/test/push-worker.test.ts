import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DELIVERIES_PER_TICK, LEASE_MS, RETRY_DELAYS_MS, runPushTick } from "../src/cron/push-worker";
import { runPushCron } from "../src/cron/neon-sync";
import { cronJobs } from "../src/cron/schedule";
import { EXPO_PUSH_URL } from "../src/push/expo-push";
import { enqueuePush, purgePushHistory, queuePushes, registerInstallation, stopUserPush, upsertSubscription } from "../src/push/store";
import { createHarness, type OutboundCall } from "./harness";
import { decryptWithNode, receiver } from "./web-push-receiver";

type Harness = ReturnType<typeof createHarness>;

const ANA = "11111111-1111-4111-8111-111111111111";
const BRUNO = "22222222-2222-4222-8222-222222222222";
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

const tick = (h: Harness, limit?: number) => runPushTick(h.env, { fetch: h.fetch, limits: limit ? { web: limit, expo: limit } : undefined }, h.now);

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
    const before = h.roundTrips.count;
    assert.deepEqual(await tick(h), { claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.equal(h.roundTrips.count - before, 1);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("sends a member push once through Web Push and Expo, in a form the subscriber can decrypt", async () => {
    const h = createHarness();
    const ana = addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    expoReplies(h, () => ({ status: "ok", id: "ticket-1" }));
    const reminder = { title: "Reunião amanhã", body: "Às 20h no Discord", url: "/c/clube/reunioes", tag: "club:1:meeting_reminder:1" };
    const pushes = [ANA, BRUNO].map((userId) => ({ eventKey: `user:${userId}`, userId, message: reminder, priority: "urgent" as const }));
    assert.equal(await queuePushes(h.env.OPS_DB, pushes, h.now()), 2);
    assert.equal(await queuePushes(h.env.OPS_DB, pushes, h.now()), 0);

    assert.deepEqual(await tick(h), { claimed: 2, sent: 2, retried: 0, failed: 0, dead: 0 });
    const web = h.outbound.calls.find((call) => call.url === `https://fcm.googleapis.com/fcm/send/${ANA}`);
    assert.ok(web);
    const headers = web.init.headers as Record<string, string>;
    assert.equal(headers["content-encoding"], "aes128gcm");
    assert.match(headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    assert.deepEqual(JSON.parse(decryptWithNode(web.init.body as Uint8Array, ana.keys, ana.auth).toString("utf8")), reminder);
    const expo = h.outbound.calls.find((call) => call.url === EXPO_PUSH_URL);
    assert.equal(expo?.init.redirect, "manual");
    assert.deepEqual(JSON.parse(String(expo?.init.body)), [
      { to: ANA_TOKEN, title: reminder.title, body: reminder.body, sound: "default", channelId: "default", priority: "high", data: { url: reminder.url, tag: reminder.tag } },
    ]);
    assert.deepEqual(rows(h, "SELECT status, attempts, sent_at FROM push_outbox"), [
      { status: "sent", attempts: 1, sent_at: h.now() },
      { status: "sent", attempts: 1, sent_at: h.now() },
    ]);

    h.outbound.calls.length = 0;
    assert.equal((await tick(h)).claimed, 0);
    assert.equal(h.outbound.calls.length, 0);
  });

  it("never sends a push canceled while its delivery is leased, even when that attempt fails transiently", async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    await enqueue(h, "club:1:game", [ANA], ["web"]);
    let release: (response: Response) => void = () => {};
    const stalledResponse = new Promise<Response>((resolve) => (release = resolve));
    h.outbound.respond = () => stalledResponse;
    const stalled = tick(h);
    while (!h.outbound.calls.length) await new Promise((resolve) => setImmediate(resolve));

    await h.env.OPS_DB.batch(stopUserPush(h.env.OPS_DB, ANA, h.now()));
    release(new Response(null, { status: 503 }));
    assert.deepEqual(await stalled, { claimed: 1, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.deepEqual(rows(h, "SELECT status, lease_token FROM push_outbox"), [{ status: "canceled", lease_token: null }]);

    h.advance(LEASE_MS + RETRY_DELAYS_MS[0]);
    h.outbound.calls.length = 0;
    h.outbound.respond = () => new Response(null, { status: 201 });
    assert.equal((await tick(h)).claimed, 0);
    assert.equal(h.outbound.calls.length, 0);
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
    assert.deepEqual(await tick(h), { claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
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
    assert.deepEqual(await tick(h), { claimed: 2, sent: 1, retried: 0, failed: 0, dead: 1 });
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

  it(`sends at most ${DELIVERIES_PER_TICK.web} Web Push requests per tick even when 25 are due`, async () => {
    const h = createHarness();
    addWebSubscription(h, ANA);
    for (let event = 0; event < 25; event += 1) await enqueue(h, `club:1:event-${event}`, [ANA], ["web"]);
    assert.equal((await tick(h)).claimed, 10);
    assert.equal(h.outbound.calls.length, 10);
    assert.deepEqual(rows(h, "SELECT status, count(*) AS n FROM push_outbox GROUP BY status ORDER BY status"), [
      { status: "pending", n: 15 },
      { status: "sent", n: 10 },
    ]);
    assert.equal((await tick(h)).claimed, 10);
    assert.equal((await tick(h)).claimed, 5);
    assert.equal(h.outbound.calls.length, 25);
  });

  it("spends one request on up to 100 Expo deliveries, beside the Web Push ones", async () => {
    const h = createHarness();
    addInstallation(h, ANA);
    addWebSubscription(h, ANA);
    expoReplies(h, () => ({ status: "ok", id: "t" }));
    for (let event = 0; event < 120; event += 1) await enqueue(h, `club:1:event-${event}`, [ANA]);
    assert.equal((await tick(h)).sent, 110);
    assert.equal(h.outbound.calls.length, 11);
    assert.equal(expoTokensSent(h).length, 100);
    assert.equal((await tick(h)).sent, 30);
    assert.equal(expoTokensSent(h).length, 120);
  });

  it("sends a meeting reminder in the next tick, ahead of the chat already waiting", async () => {
    const h = createHarness();
    const ana = addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    expoReplies(h, () => ({ status: "ok", id: "t" }));
    const push = (eventKey: string, title: string, priority: "urgent" | "normal") => ({ eventKey, userId: ANA, message: { ...message, title }, priority });
    await queuePushes(h.env.OPS_DB, Array.from({ length: 300 }, (_, n) => push(`user:chat-${n}`, "Mensagem", "normal")), h.now());
    h.advance(60_000);
    await queuePushes(h.env.OPS_DB, [push("user:reminder", "Reunião em 3 horas", "urgent")], h.now());
    await tick(h);
    const web = h.outbound.calls.filter((call) => call.url !== EXPO_PUSH_URL).map((call) => JSON.parse(decryptWithNode(call.init.body as Uint8Array, ana.keys, ana.auth).toString("utf8")) as { title: string });
    const phone = JSON.parse(String(h.outbound.calls.find((call) => call.url === EXPO_PUSH_URL)?.init.body)) as { title: string }[];
    for (const titles of [web, phone]) assert.equal(titles.filter(({ title }) => title === "Reunião em 3 horas").length, 1);
  });

  it("sends the chat ahead of the daily vote reminders already waiting", async () => {
    const h = createHarness();
    Object.assign(h.env, { POSTGREST_URL: "https://db.test/rest/v1" });
    const members = [ANA, ...Array.from({ length: DELIVERIES_PER_TICK.web }, (_, n) => `member-${n}`)];
    for (const member of members) addWebSubscription(h, member);
    const pending = members.map((user_id) => ({ user_id, pending: 2, clubs: 1, club_name: "Turma", club_slug: "turma" }));
    h.outbound.respond = ({ url }) => (url.endsWith("/rpc/pending_vote_reminders") ? Response.json(pending) : new Response(null, { status: 201 }));
    assert.deepEqual(await cronJobs(h.fetch)["0 22 * * *"](h.env, h.now), { members: members.length, queued: members.length });
    h.advance(60_000);
    await queuePushes(h.env.OPS_DB, [{ eventKey: "user:chat", userId: ANA, message, priority: "normal" }], h.now());
    assert.equal((await tick(h)).sent, DELIVERIES_PER_TICK.web);
    assert.equal(h.sqlite.prepare("SELECT status FROM push_outbox WHERE event_key = 'user:chat'").get()?.status, "sent");
  });

  it("spends 33 of the 50 subrequests of the Free plan in the busiest tick, counting each D1 statement", async () => {
    const h = createHarness();
    Object.assign(h.env, { POSTGREST_URL: "https://db.test/rest/v1" });
    addWebSubscription(h, ANA);
    addInstallation(h, ANA);
    for (let event = 0; event < 120; event += 1) await enqueue(h, `club:1:event-${event}`, [ANA]);
    h.sqlite.prepare("INSERT INTO neon_wakes (id, due_at) VALUES ('meeting:x', 0)").run();
    let claims = 0;
    h.outbound.respond = ({ url, init }) => {
      const path = url.replace("https://db.test/rest/v1/", "").split("?")[0];
      if (url === EXPO_PUSH_URL) return Response.json({ data: (JSON.parse(String(init.body)) as unknown[]).map(() => ({ status: "error", details: { error: "DeviceNotRegistered" } })) });
      if (path === url) return new Response(null, { status: 410 });
      if (path === "rpc/claim_due_meeting_reminders") return Response.json(8);
      if (path === "rpc/claim_user_push_jobs") {
        claims += 1;
        return Response.json(
          Array.from({ length: 100 }, (_, n) => ({ job_id: `job-${claims}-${n}`, recipient_user_id: ANA, event_key: `user:${claims}-${n}`, message: { ...message, kind: "message_new" } })),
        );
      }
      if (path === "club_meetings") return Response.json([{ id: ANA, status: "scheduled", starts_at: new Date(h.now() + 10 * 24 * 60 * 60_000).toISOString() }]);
      return Response.json(path === "notification_outbox" && init.method === "GET" ? [{ id: "more" }] : []);
    };
    const before = h.roundTrips.statements;
    const result = await runPushCron(h.env, { fetch: h.fetch }, h.now);
    assert.deepEqual([result.wakes, result.claimed, claims], [1, 110, 2]);
    const subrequests = h.roundTrips.statements - before + h.outbound.calls.length;
    const clearingTheWake = 1;
    assert.equal(subrequests + clearingTheWake, 33);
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
    await enqueue(h, "club:1:game", [ANA], ["web"]);
    await h.env.OPS_DB.batch(stopUserPush(h.env.OPS_DB, ANA, h.now()));
    assert.deepEqual(rows(h, "SELECT status FROM push_outbox"), [{ status: "canceled" }]);
    h.advance(7 * 24 * 60 * 60_000);
    await purgePushHistory(h.env.OPS_DB, h.now());
    assert.equal(rows(h, "SELECT id FROM push_outbox").length, 0);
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
    assert.equal(statements.length, 4);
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
    assert.deepEqual(await trending(h.env, h.now), { neon: "skipped", trending: "skipped" });
    assert.equal(h.outbound.calls.length, 0);

    Object.assign(h.env, { TRENDING_CRON_URL: "https://clubedojogo.test/api/explore/trending", TRENDING_CRON_SECRET: "cron-secret" });
    h.outbound.respond = () => new Response(null, { status: 200 });
    assert.deepEqual(await trending(h.env, h.now), { neon: "skipped", trending: "refreshed" });
    assert.equal(h.outbound.calls[0].url, "https://clubedojogo.test/api/explore/trending");
    assert.deepEqual(h.outbound.calls[0].init.headers, { authorization: "Bearer cron-secret" });

    h.outbound.respond = () => new Response(null, { status: 500 });
    await assert.rejects(trending(h.env, h.now), /HTTP 500/);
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
      "https://localhost./trending",
      "https://api.internal./trending",
      "https://printer.local./trending",
      "https://clubedojogo.localhost../trending",
      "https://user:pass@clubedojogo.test/trending",
      "https://clubedojogo.test:8443/trending",
    ]) {
      Object.assign(h.env, { TRENDING_CRON_URL: url, TRENDING_CRON_SECRET: "cron-secret" });
      await assert.rejects(trending(h.env, h.now), /TRENDING_CRON_URL/, url);
    }
    assert.equal(h.outbound.calls.length, 0);
  });
});

function stallFirstCall(h: Harness, then: () => Response = () => new Response(null, { status: 201 })) {
  let release: (response: Response) => void = () => {};
  const stalledResponse = new Promise<Response>((resolve) => (release = resolve));
  h.outbound.respond = () => (h.outbound.calls.length === 1 ? stalledResponse : then());
  return {
    release,
    reached: async () => {
      while (!h.outbound.calls.length) await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

const goneReply = (channel: "web" | "expo") =>
  channel === "web" ? new Response(null, { status: 410 }) : Response.json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] });

const expoOk = () => Response.json({ data: [{ status: "ok", id: "t" }] });

const reinstall = (h: Harness, installationId: string, token = ANA_TOKEN) =>
  registerInstallation(h.env.OPS_DB, { userId: ANA, installationId, expoPushToken: token, platform: "ios", appVersion: null }, h.now());

const expoTokensSent = (h: Harness) =>
  h.outbound.calls.filter((call) => call.url === EXPO_PUSH_URL).flatMap((call) => (JSON.parse(String(call.init.body)) as { to: string }[]).map(({ to }) => to));

describe("a gone reply from a stale delivery", () => {
  for (const channel of ["web", "expo"] as const) {
    const table = channel === "web" ? "push_subscriptions" : "native_push_installations";

    it(`keeps a ${channel} target the member re-registered while the older delivery was in flight`, async () => {
      const h = createHarness();
      const endpoint = `https://fcm.googleapis.com/fcm/send/${ANA}`;
      if (channel === "web") addWebSubscription(h, ANA, endpoint);
      else await reinstall(h, "installation-ana-1");
      await enqueue(h, "club:1:game", [ANA], [channel]);
      const stall = stallFirstCall(h);
      const stalled = tick(h);
      await stall.reached();

      h.advance(100);
      if (channel === "web") {
        const fresh = receiver().subscription;
        await upsertSubscription(h.env.OPS_DB, { userId: ANA, endpoint, p256dh: fresh.p256dh, auth: fresh.auth, userAgent: null }, h.now());
      } else await reinstall(h, "installation-ana-1");
      stall.release(goneReply(channel));
      assert.equal((await stalled).dead, 1);

      assert.deepEqual(rows(h, `SELECT disabled_at, version FROM ${table}`), [{ disabled_at: null, version: 2 }]);
      assert.deepEqual(await enqueue(h, "club:1:next", [ANA], [channel]), { queued: 1, changed: true });
    });

    it(`keeps a ${channel} target when the gone reply arrives after the lease expired and no tick reclaimed it`, async () => {
      const h = createHarness();
      if (channel === "web") addWebSubscription(h, ANA);
      else addInstallation(h, ANA);
      await enqueue(h, "club:1:game", [ANA], [channel]);
      const stall = stallFirstCall(h);
      const stalled = tick(h);
      await stall.reached();

      h.advance(LEASE_MS);
      stall.release(goneReply(channel));
      await stalled;

      assert.deepEqual(rows(h, `SELECT disabled_at, version FROM ${table}`), [{ disabled_at: null, version: 1 }]);
      assert.deepEqual(await enqueue(h, "club:1:next", [ANA], [channel]), { queued: 1, changed: true });
    });
  }
});

describe("an Expo token re-registered by the same member under a new installation id", () => {
  it("still delivers what was queued for the previous installation", async () => {
    const h = createHarness();
    await reinstall(h, "installation-ana-1");
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    await reinstall(h, "installation-ana-2");
    h.outbound.respond = expoOk;

    assert.deepEqual(await tick(h), { claimed: 1, sent: 1, retried: 0, failed: 0, dead: 0 });
    assert.deepEqual(expoTokensSent(h), [ANA_TOKEN]);
  });

  it("sends an event once when it is enqueued again while the previous installation's delivery is in flight", async () => {
    const h = createHarness();
    await reinstall(h, "installation-ana-1");
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    const stall = stallFirstCall(h, expoOk);
    const stalled = tick(h);
    await stall.reached();

    await reinstall(h, "installation-ana-2");
    assert.deepEqual(await enqueue(h, "club:1:game", [ANA], ["expo"]), { queued: 0, changed: true });
    assert.equal((await tick(h)).claimed, 0);
    stall.release(expoOk());
    assert.equal((await stalled).sent, 1);

    h.advance(LEASE_MS);
    assert.equal((await tick(h)).claimed, 0);
    assert.deepEqual(expoTokensSent(h), [ANA_TOKEN]);
  });

  it("sends an event once when the new installation already had its own delivery for it", async () => {
    const h = createHarness();
    const otherToken = "ExpoPushToken[ana-other-0123456789]";
    await reinstall(h, "installation-ana-1");
    await reinstall(h, "installation-ana-2", otherToken);
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    await reinstall(h, "installation-ana-2");
    h.outbound.respond = expoOk;

    assert.deepEqual(await tick(h), { claimed: 1, sent: 1, retried: 0, failed: 0, dead: 0 });
    assert.deepEqual(expoTokensSent(h), [ANA_TOKEN]);
    assert.deepEqual(rows(h, "SELECT status FROM push_outbox ORDER BY status"), [{ status: "canceled" }, { status: "sent" }]);
  });

  it("drops the new installation's queued copy of an event the previous installation is already delivering", async () => {
    const h = createHarness();
    const otherToken = "ExpoPushToken[ana-other-0123456789]";
    await reinstall(h, "installation-ana-1");
    await reinstall(h, "installation-ana-2", otherToken);
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    h.sqlite
      .prepare("UPDATE push_outbox SET next_attempt_at = next_attempt_at + 1 WHERE target_id = (SELECT id FROM native_push_installations WHERE installation_id = 'installation-ana-2')")
      .run();
    const stall = stallFirstCall(h, expoOk);
    const stalled = tick(h, 1);
    await stall.reached();

    await reinstall(h, "installation-ana-2");
    stall.release(expoOk());
    assert.equal((await stalled).sent, 1);
    h.advance(LEASE_MS);
    assert.equal((await tick(h)).claimed, 0);
    assert.deepEqual(expoTokensSent(h), [ANA_TOKEN]);
  });

  it("retries an in-flight delivery on the new installation even when the new installation already had a pending copy", async () => {
    const h = createHarness();
    const otherToken = "ExpoPushToken[ana-other-0123456789]";
    await reinstall(h, "installation-ana-1");
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    const stall = stallFirstCall(h, expoOk);
    const stalled = tick(h);
    await stall.reached();

    await reinstall(h, "installation-ana-2", otherToken);
    assert.deepEqual(await enqueue(h, "club:1:game", [ANA], ["expo"]), { queued: 1, changed: true });
    await reinstall(h, "installation-ana-2");

    stall.release(new Response(null, { status: 503 }));
    assert.deepEqual(await stalled, { claimed: 1, sent: 0, retried: 1, failed: 0, dead: 0 });
    h.advance(60_000);
    h.outbound.respond = expoOk;
    assert.deepEqual(await tick(h), { claimed: 1, sent: 1, retried: 0, failed: 0, dead: 0 });
    assert.deepEqual(expoTokensSent(h), [ANA_TOKEN, ANA_TOKEN]);
    assert.deepEqual(await enqueue(h, "club:1:game", [ANA], ["expo"]), { queued: 0, changed: true });
  });

  it("does not retry the new installation's in-flight copy onto a token the previous installation already delivered", async () => {
    const h = createHarness();
    const otherToken = "ExpoPushToken[ana-other-0123456789]";
    await reinstall(h, "installation-ana-1");
    await reinstall(h, "installation-ana-2", otherToken);
    await enqueue(h, "club:1:game", [ANA], ["expo"]);
    const stall = stallFirstCall(h, expoOk);
    const stalled = tick(h);
    await stall.reached();

    await reinstall(h, "installation-ana-2");
    const sent = JSON.parse(String(h.outbound.calls[0].init?.body)) as { to: string }[];
    stall.release(
      Response.json({
        data: sent.map(({ to }) =>
          to === ANA_TOKEN ? { status: "ok", id: "ok-1" } : { status: "error", details: { error: "MessageRateExceeded" } },
        ),
      }),
    );
    assert.deepEqual(await stalled, { claimed: 2, sent: 1, retried: 0, failed: 0, dead: 0 });
    h.advance(60_000);
    assert.deepEqual(await tick(h), { claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.equal(expoTokensSent(h).filter((token) => token === ANA_TOKEN).length, 1);
  });

  it("moves a pending delivery over a terminal row on the new installation and cancels an old lease when new already sent", async () => {
    const h = createHarness();
    const otherToken = "ExpoPushToken[ana-other-0123456789]";
    await reinstall(h, "installation-ana-1");
    await reinstall(h, "installation-ana-2", otherToken);
    await enqueue(h, "club:1:already-sent", [ANA], ["expo"]);
    h.sqlite
      .prepare("UPDATE push_outbox SET next_attempt_at = next_attempt_at + 1 WHERE target_id = (SELECT id FROM native_push_installations WHERE installation_id = 'installation-ana-1')")
      .run();
    h.outbound.respond = expoOk;
    assert.equal((await tick(h, 1)).sent, 1);

    h.advance(1);
    const stall = stallFirstCall(h, expoOk);
    const stalled = tick(h, 1);
    await stall.reached();

    await enqueue(h, "club:1:over-canceled", [ANA], ["expo"]);
    h.sqlite
      .prepare("UPDATE push_outbox SET status = 'canceled' WHERE event_key = 'club:1:over-canceled' AND target_id = (SELECT id FROM native_push_installations WHERE installation_id = 'installation-ana-2')")
      .run();

    await reinstall(h, "installation-ana-2");
    stall.release(new Response(null, { status: 503 }));
    assert.deepEqual(await stalled, { claimed: 1, sent: 0, retried: 0, failed: 0, dead: 0 });

    h.advance(60_000);
    h.outbound.respond = expoOk;
    assert.deepEqual(await tick(h), { claimed: 1, sent: 1, retried: 0, failed: 0, dead: 0 });
    assert.deepEqual(
      rows(h, "SELECT event_key, status FROM push_outbox WHERE target_id = (SELECT id FROM native_push_installations WHERE installation_id = 'installation-ana-2') ORDER BY event_key"),
      [
        { event_key: "club:1:already-sent", status: "sent" },
        { event_key: "club:1:over-canceled", status: "sent" },
      ],
    );
  });
});
