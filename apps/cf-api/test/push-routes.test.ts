import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { meetingReminderSchedule } from "@clube-do-jogo/domain/meetings";
import { createHarness, EXPO_PROJECT_ID, PUSH_ENQUEUE_SECRET, PUSH_WORKER_SECRET } from "./harness";
import { receiver } from "./web-push-receiver";

type Harness = ReturnType<typeof createHarness>;

const ANA = "11111111-1111-4111-8111-111111111111";
const BRUNO = "22222222-2222-4222-8222-222222222222";
const CAIO = "33333333-3333-4333-8333-333333333333";
const FCM = "https://fcm.googleapis.com/fcm/send/";
const MEETING = "44444444-4444-4444-8444-444444444444";
const CLUB = "55555555-5555-4555-8555-555555555555";
const message = { title: "Novo jogo", body: "Hades entrou na votação", url: "/c/clube/ranking", tag: "club:1:game" };

async function call(h: Harness, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return h.request(path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const asUser = async (h: Harness, userId: string, method: string, path: string, body?: unknown) =>
  call(h, method, path, body, await h.bearer(userId));

const asService = (h: Harness, method: string, path: string, body?: unknown, secret = PUSH_ENQUEUE_SECRET) =>
  call(h, method, path, body, { authorization: `Bearer ${secret}` });

function subscription(endpoint = `${FCM}${randomBytes(8).toString("hex")}`) {
  return { endpoint, keys: receiver().subscription };
}

const expoToken = (seed: string) => `ExponentPushToken[${seed.padEnd(22, "x")}]`;

function installation(installationId = "install-ana-1", token = expoToken("ana")) {
  return { installationId, expoPushToken: token, projectId: EXPO_PROJECT_ID, platform: "android", appVersion: "1.4.0" };
}

function rows(h: Harness, sql: string, ...params: (string | number)[]) {
  return h.sqlite.prepare(sql).all(...params).map((row) => ({ ...row }));
}

describe("POST /v1/push/subscribe", () => {
  it("requires a valid access token", async () => {
    const h = createHarness();
    assert.equal((await call(h, "POST", "/v1/push/subscribe", subscription())).status, 401);
    assert.equal((await call(h, "POST", "/v1/push/subscribe", subscription(), { authorization: "Bearer forged" })).status, 401);
    assert.equal(rows(h, "SELECT id FROM push_subscriptions").length, 0);
  });

  it("stores the caller's subscription and reports it through the status route", async () => {
    const h = createHarness();
    const body = subscription();
    const response = await asUser(h, ANA, "POST", "/v1/push/subscribe", body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    const status = await asUser(h, ANA, "GET", `/v1/push/subscribe/status?endpoint=${encodeURIComponent(body.endpoint)}`);
    assert.equal(status.headers.get("cache-control"), "no-store");
    assert.deepEqual(await status.json(), { subscribed: true, count: 1, owned: true });
    assert.deepEqual(await (await asUser(h, BRUNO, "GET", "/v1/push/subscribe/status")).json(), { subscribed: false, count: 0, owned: false });
  });

  it("rejects endpoints outside the push services, including private, loopback and credentialed URLs", async () => {
    const h = createHarness();
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/a",
      "https://127.0.0.1/push",
      "https://localhost/push",
      "https://[::1]/push",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.8/push",
      "https://printer.local/push",
      "https://api.internal/push",
      "https://user:pass@fcm.googleapis.com/fcm/send/a",
      "https://fcm.googleapis.com:8443/fcm/send/a",
      "https://fcm.googleapis.com.evil.test/fcm/send/a",
      "https://push.apple.com/x",
      "https://evilpush.apple.com/x",
      "not a url",
    ]) {
      const response = await asUser(h, ANA, "POST", "/v1/push/subscribe", subscription(endpoint));
      assert.equal(response.status, 400, endpoint);
      assert.deepEqual(await response.json(), { error: "endpoint_not_allowed" }, endpoint);
    }
    assert.equal((await asUser(h, ANA, "POST", "/v1/push/subscribe", subscription("https://web.push.apple.com/QGx"))).status, 200);
    assert.equal(rows(h, "SELECT id FROM push_subscriptions").length, 1);
  });

  it("rejects p256dh keys that are not uncompressed P-256 points and auth secrets that are not 16 bytes", async () => {
    const h = createHarness();
    const valid = subscription();
    const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url");
    for (const keys of [
      { ...valid.keys, p256dh: valid.keys.p256dh.slice(0, 40) },
      { ...valid.keys, p256dh: offCurve },
      { ...valid.keys, p256dh: "not+base64/url" },
      { ...valid.keys, auth: randomBytes(15).toString("base64url") },
      { p256dh: valid.keys.p256dh },
    ]) {
      assert.equal((await asUser(h, ANA, "POST", "/v1/push/subscribe", { endpoint: valid.endpoint, keys })).status, 400);
    }
    assert.equal(rows(h, "SELECT id FROM push_subscriptions").length, 0);
  });

  it("keeps another member's endpoint unless the browser presents the same keys", async () => {
    const h = createHarness();
    const ana = subscription();
    await asUser(h, ANA, "POST", "/v1/push/subscribe", ana);
    const stolen = await asUser(h, BRUNO, "POST", "/v1/push/subscribe", { endpoint: ana.endpoint, keys: receiver().subscription });
    assert.equal(stolen.status, 409);
    assert.deepEqual(rows(h, "SELECT user_id FROM push_subscriptions"), [{ user_id: ANA }]);

    assert.equal((await asUser(h, BRUNO, "DELETE", "/v1/push/subscribe", { endpoint: ana.endpoint })).status, 200);
    assert.deepEqual(rows(h, "SELECT user_id, disabled_at FROM push_subscriptions"), [{ user_id: ANA, disabled_at: null }]);

    assert.equal((await asUser(h, BRUNO, "POST", "/v1/push/subscribe", ana)).status, 200);
    assert.deepEqual(rows(h, "SELECT user_id FROM push_subscriptions"), [{ user_id: BRUNO }]);
  });

  it("disables the caller's subscription on DELETE", async () => {
    const h = createHarness();
    const ana = subscription();
    await asUser(h, ANA, "POST", "/v1/push/subscribe", ana);
    assert.equal((await asUser(h, ANA, "DELETE", "/v1/push/subscribe", { endpoint: ana.endpoint })).status, 200);
    assert.deepEqual(await (await asUser(h, ANA, "GET", "/v1/push/subscribe/status")).json(), { subscribed: false, count: 0, owned: false });
    assert.equal((await asUser(h, ANA, "POST", "/v1/push/subscribe", ana)).status, 200);
    assert.equal((await (await asUser(h, ANA, "GET", "/v1/push/subscribe/status")).json() as { count: number }).count, 1);
  });

  it("is limited per member by READ_LIMITER", async () => {
    const h = createHarness();
    h.blocked.add("READ_LIMITER");
    assert.equal((await asUser(h, ANA, "POST", "/v1/push/subscribe", subscription())).status, 429);
    assert.deepEqual(h.limiterKeys.READ_LIMITER, [ANA]);
  });
});

describe("/v1/push/native-installations", () => {
  it("registers, rotates, transfers and unlinks an Expo installation", async () => {
    const h = createHarness();
    const first = await asUser(h, ANA, "POST", "/v1/push/native-installations", installation());
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), {
      installation: { installationId: "install-ana-1", projectId: EXPO_PROJECT_ID, platform: "android", linkedAt: new Date(h.now()).toISOString() },
      rotated: false,
      transferred: false,
    });

    const rotated = await asUser(h, ANA, "POST", "/v1/push/native-installations", installation("install-ana-1", expoToken("ana2")));
    assert.equal((await rotated.json() as { rotated: boolean }).rotated, true);

    const transferred = await asUser(h, BRUNO, "POST", "/v1/push/native-installations", installation("install-ana-1", expoToken("ana2")));
    assert.equal((await transferred.json() as { transferred: boolean }).transferred, true);
    assert.deepEqual(
      rows(h, "SELECT user_id, disabled_at IS NULL AS active FROM native_push_installations ORDER BY user_id"),
      [
        { user_id: ANA, active: 0 },
        { user_id: BRUNO, active: 1 },
      ],
    );

    const wrongToken = await asUser(h, BRUNO, "DELETE", "/v1/push/native-installations", { installationId: "install-ana-1", expoPushToken: expoToken("old") });
    assert.deepEqual(await wrongToken.json(), { unlinked: false });
    const otherUser = await asUser(h, CAIO, "DELETE", "/v1/push/native-installations", { installationId: "install-ana-1", expoPushToken: expoToken("ana2") });
    assert.deepEqual(await otherUser.json(), { unlinked: false });
    const unlinked = await asUser(h, BRUNO, "DELETE", "/v1/push/native-installations", { installationId: "install-ana-1", expoPushToken: expoToken("ana2") });
    assert.deepEqual(await unlinked.json(), { unlinked: true });
  });

  it("never lets another account take over an installation by its id alone or its token alone", async () => {
    const h = createHarness();
    await asUser(h, ANA, "POST", "/v1/push/native-installations", installation("install-shared", expoToken("ana")));

    const sameId = await asUser(h, BRUNO, "POST", "/v1/push/native-installations", installation("install-shared", expoToken("bruno")));
    assert.equal(sameId.status, 200);
    assert.equal((await sameId.json() as { transferred: boolean }).transferred, false);

    const sameToken = await asUser(h, BRUNO, "POST", "/v1/push/native-installations", installation("install-bruno", expoToken("ana")));
    assert.equal(sameToken.status, 409);
    assert.deepEqual(await sameToken.json(), { error: "push_token_owned_by_other" });
    assert.deepEqual(
      rows(h, "SELECT user_id, installation_id, disabled_at IS NULL AS active FROM native_push_installations ORDER BY user_id"),
      [
        { user_id: ANA, installation_id: "install-shared", active: 1 },
        { user_id: BRUNO, installation_id: "install-shared", active: 1 },
      ],
    );

    const sameDevice = await asUser(h, BRUNO, "POST", "/v1/push/native-installations", installation("install-shared", expoToken("ana")));
    assert.equal((await sameDevice.json() as { transferred: boolean }).transferred, true);
    assert.deepEqual(
      rows(h, "SELECT user_id, expo_push_token, disabled_at IS NULL AS active FROM native_push_installations ORDER BY user_id"),
      [
        { user_id: ANA, expo_push_token: expoToken("ana"), active: 0 },
        { user_id: BRUNO, expo_push_token: expoToken("ana"), active: 1 },
      ],
    );
  });

  it("keeps one active installation per Expo token when a member registers it under a new installation id", async () => {
    const h = createHarness();
    await asUser(h, ANA, "POST", "/v1/push/native-installations", installation("install-ana-1", expoToken("ana")));
    const reinstalled = await asUser(h, ANA, "POST", "/v1/push/native-installations", installation("install-ana-2", expoToken("ana")));
    assert.equal(reinstalled.status, 200);
    assert.deepEqual(rows(h, "SELECT installation_id FROM native_push_installations WHERE disabled_at IS NULL"), [{ installation_id: "install-ana-2" }]);

    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", { eventKey: "club:1:game", userIds: [ANA], message })).json(), {
      queued: 1,
      changed: true,
    });
    h.outbound.respond = () => Response.json({ data: [{ status: "ok", id: "t" }] });
    delete (h.env as { VAPID_PUBLIC_KEY?: string }).VAPID_PUBLIC_KEY;
    assert.equal((await (await asService(h, "POST", "/v1/push/worker", undefined, PUSH_WORKER_SECRET)).json() as { sent: number }).sent, 1);
    assert.deepEqual(JSON.parse(String(h.outbound.calls[0].init.body)).map((sent: { to: string }) => sent.to), [expoToken("ana")]);
    assert.throws(() =>
      h.sqlite
        .prepare("INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at) VALUES ('x', ?, 'install-ana-3', ?, 'ios', 0, 0)")
        .run(ANA, expoToken("ana")),
    );
  });

  it("rejects malformed tokens, unknown platforms, another Expo project and missing auth", async () => {
    const h = createHarness();
    for (const body of [
      installation("install-ana-1", "ExpoPushToken[short]"),
      installation("install-ana-1", "ExponentPushToken[../../etc]"),
      installation("tiny", expoToken("ana")),
      { ...installation(), platform: "web" },
    ]) {
      assert.equal((await asUser(h, ANA, "POST", "/v1/push/native-installations", body)).status, 400);
    }
    const project = await asUser(h, ANA, "POST", "/v1/push/native-installations", { ...installation(), projectId: "other" });
    assert.deepEqual(await project.json(), { error: "invalid_project" });
    assert.equal((await call(h, "POST", "/v1/push/native-installations", installation())).status, 401);
    assert.equal(rows(h, "SELECT id FROM native_push_installations").length, 0);
  });
});

describe("POST /v1/push/enqueue", () => {
  async function seed(h: Harness) {
    for (const user of [ANA, BRUNO, CAIO]) await asUser(h, user, "POST", "/v1/push/subscribe", subscription());
    await asUser(h, ANA, "POST", "/v1/push/native-installations", installation());
    await asUser(h, CAIO, "DELETE", "/v1/push/subscribe", { endpoint: (rows(h, "SELECT endpoint FROM push_subscriptions WHERE user_id = ?", CAIO)[0].endpoint as string) });
  }

  it("requires PUSH_ENQUEUE_SECRET and answers 503 when it is unset", async () => {
    const h = createHarness();
    const body = { eventKey: "club:1:game", userIds: [ANA], message };
    assert.equal((await call(h, "POST", "/v1/push/enqueue", body)).status, 401);
    assert.equal((await asService(h, "POST", "/v1/push/enqueue", body, "wrong")).status, 401);
    assert.equal((await asService(h, "POST", "/v1/push/enqueue", body, PUSH_WORKER_SECRET)).status, 401);
    assert.equal((await asUser(h, ANA, "POST", "/v1/push/enqueue", body)).status, 401);
    delete (h.env as { PUSH_ENQUEUE_SECRET?: string }).PUSH_ENQUEUE_SECRET;
    assert.equal((await asService(h, "POST", "/v1/push/enqueue", body)).status, 503);
  });

  it("queues one row per active subscription and installation of the recipients, once per event", async () => {
    const h = createHarness();
    await seed(h);
    const body = { eventKey: "club:1:game:2026-12", userIds: [ANA, CAIO], message };
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", body)).json(), { queued: 2, changed: true });
    assert.deepEqual(
      rows(h, "SELECT channel, user_id, status, attempts, payload_json FROM push_outbox ORDER BY channel").map((row) => ({ ...row, payload_json: JSON.parse(row.payload_json as string) })),
      [
        { channel: "expo", user_id: ANA, status: "pending", attempts: 0, payload_json: message },
        { channel: "web", user_id: ANA, status: "pending", attempts: 0, payload_json: message },
      ],
    );
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", body)).json(), { queued: 0, changed: true });
    assert.equal(rows(h, "SELECT id FROM push_outbox").length, 2);
  });

  it("queues only when the push_state value changes and keys each change by its sequence", async () => {
    const h = createHarness();
    await seed(h);
    const leader = (value: string | null) => ({
      eventKey: "ranking-leader:club-1:2026-12",
      userIds: [ANA, BRUNO],
      message,
      state: { key: "ranking-leader:club-1:2026-12", value },
    });
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", leader("hades"))).json(), { queued: 3, changed: true });
    h.advance(1000);
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", leader("hades"))).json(), { queued: 0, changed: false });
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", leader("celeste"))).json(), { queued: 3, changed: true });
    h.advance(1000);
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/enqueue", leader("hades"))).json(), { queued: 3, changed: true });
    assert.deepEqual(rows(h, "SELECT value_text, sequence FROM push_state"), [{ value_text: "hades", sequence: 3 }]);
    assert.equal(rows(h, "SELECT DISTINCT event_key AS k FROM push_outbox WHERE channel = 'web'").length, 3);
  });

  it("queues only for the call that changed push_state when two calls land in the same millisecond", async () => {
    const h = createHarness();
    await seed(h);
    const state = { key: "ranking-leader:club-1:2026-12", value: "hades" };
    const first = await asService(h, "POST", "/v1/push/enqueue", { eventKey: "ranking-leader:club-1", userIds: [ANA], message, state });
    const second = await asService(h, "POST", "/v1/push/enqueue", { eventKey: "ranking-leader:club-1", userIds: [BRUNO], message, state });
    assert.deepEqual([await first.json(), await second.json()], [
      { queued: 2, changed: true },
      { queued: 0, changed: false },
    ]);
    assert.deepEqual(rows(h, "SELECT DISTINCT user_id FROM push_outbox"), [{ user_id: ANA }]);
  });

  it("rejects malformed events, messages, recipients and state", async () => {
    const h = createHarness();
    const valid = { eventKey: "club:1:game", userIds: [ANA], message };
    for (const body of [
      { ...valid, eventKey: "has space" },
      { ...valid, userIds: [] },
      { ...valid, userIds: ["'; DROP TABLE push_outbox; --"] },
      { ...valid, message: { ...message, url: "https://evil.test" } },
      { ...valid, message: { ...message, url: "//evil.test" } },
      { ...valid, message: { ...message, title: "" } },
      { ...valid, message: { ...message, body: "x".repeat(1001) } },
      { ...valid, state: { key: "" , value: "x" } },
      { ...valid, state: { key: "k", value: 3 } },
    ]) {
      assert.equal((await asService(h, "POST", "/v1/push/enqueue", body)).status, 400, JSON.stringify(body));
    }
  });
});

describe("/v1/push/reminders", () => {
  const remindAt = "2026-12-14T22:00:00.000Z";
  const reminder = { meetingId: MEETING, clubId: CLUB, userIds: [ANA, BRUNO], remindAt, title: "Reunião amanhã", body: "Às 20h", url: "/c/clube/reunioes" };

  it("schedules reminders idempotently and cancels the pending ones for a meeting", async () => {
    const h = createHarness();
    assert.equal((await call(h, "POST", "/v1/push/reminders", reminder)).status, 401);
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", reminder)).json(), { scheduled: 2 });
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", { ...reminder, title: "Reunião remarcada" })).json(), { scheduled: 2 });
    assert.deepEqual(rows(h, "SELECT DISTINCT title, remind_at FROM meeting_reminders"), [{ title: "Reunião remarcada", remind_at: Date.parse(remindAt) }]);

    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}`)).json(), { canceled: 2, dropped: 0 });
    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}`)).json(), { canceled: 0, dropped: 0 });
    assert.equal(rows(h, "SELECT id FROM meeting_reminders WHERE canceled_at IS NULL").length, 0);

    assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", reminder)).json(), { scheduled: 2 });
    assert.equal(rows(h, "SELECT id FROM meeting_reminders WHERE canceled_at IS NULL").length, 2);
  });

  it("replaces a member's unsent reminder when the meeting is rescheduled", async () => {
    const h = createHarness();
    const later = "2026-12-15T22:00:00.000Z";
    await asService(h, "POST", "/v1/push/reminders", reminder);
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", { ...reminder, remindAt: later })).json(), { scheduled: 2 });
    assert.deepEqual(rows(h, "SELECT DISTINCT remind_at FROM meeting_reminders WHERE canceled_at IS NULL"), [{ remind_at: Date.parse(later) }]);
  });

  it("keeps one reminder per kind the domain schedules, and replaces or cancels each kind on its own", async () => {
    const h = createHarness();
    const starts = Date.parse("2026-12-23T12:00:00Z");
    const schedule = meetingReminderSchedule({ status: "scheduled", starts_at: new Date(starts).toISOString() }, null, new Date(h.now()));
    assert.deepEqual(schedule.map(({ kind }) => kind), ["rsvp_7d", "rsvp_3d", "rsvp_1d"]);
    for (const { kind, dueAt } of schedule) {
      assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", { ...reminder, kind, remindAt: dueAt.toISOString() })).json(), { scheduled: 2 });
    }
    const active = () => rows(h, "SELECT DISTINCT kind, remind_at FROM meeting_reminders WHERE canceled_at IS NULL ORDER BY remind_at");
    assert.deepEqual(active(), schedule.map(({ kind, dueAt }) => ({ kind, remind_at: dueAt.getTime() })));

    const moved = starts - 3 * 24 * 60 * 60_000 + 60 * 60_000;
    await asService(h, "POST", "/v1/push/reminders", { ...reminder, kind: "rsvp_3d", remindAt: new Date(moved).toISOString() });
    assert.deepEqual(active().map(({ kind, remind_at }) => [kind, remind_at === moved]), [["rsvp_7d", false], ["rsvp_3d", true], ["rsvp_1d", false]]);

    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?kind=rsvp_1d&userId=${ANA}`)).json(), { canceled: 1, dropped: 0 });
    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?kind=rsvp_1d`)).json(), { canceled: 1, dropped: 0 });
    assert.deepEqual(active().map(({ kind }) => kind), ["rsvp_7d", "rsvp_3d"]);
    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?clubId=other-club`)).json(), { canceled: 0, dropped: 0 });
    assert.deepEqual(await (await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?clubId=${CLUB}`)).json(), { canceled: 4, dropped: 0 });

    assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, kind: "rsvp_2h" })).status, 400);
    assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, kind: 7 })).status, 400);
    assert.equal((await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?kind=rsvp_2h`)).status, 400);
    assert.equal((await asService(h, "DELETE", `/v1/push/reminders/${MEETING}?userId=a%20b`)).status, 400);
  });

  it("rejects a remindAt that is not a real calendar date", async () => {
    const h = createHarness();
    for (const remindAt of ["2027-02-30T12:00:00Z", "2027-04-31T12:00:00Z", "2027-13-01T12:00:00Z", "2027-02-28T25:00:00Z", "2027-02-28"]) {
      assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, remindAt })).status, 400, remindAt);
    }
    assert.equal(rows(h, "SELECT id FROM meeting_reminders").length, 0);
    assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, remindAt: "2028-02-29T12:00:00-03:00" })).status, 200);
  });

  it("rejects reminders in the past and malformed ids", async () => {
    const h = createHarness();
    assert.deepEqual(await (await asService(h, "POST", "/v1/push/reminders", { ...reminder, remindAt: "2026-12-13T11:00:00Z" })).json(), {
      error: "remind_at_in_past",
    });
    assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, meetingId: "../x" })).status, 400);
    assert.equal((await asService(h, "POST", "/v1/push/reminders", { ...reminder, remindAt: "tomorrow" })).status, 400);
    assert.equal((await asService(h, "DELETE", "/v1/push/reminders/a%20b")).status, 400);
  });
});

describe("request body limits", () => {
  it("answers 413 before parsing a body over the route's limit", async () => {
    const h = createHarness();
    const mebibyte = "x".repeat(1024 * 1024);
    const enqueue = await asService(h, "POST", "/v1/push/enqueue", { eventKey: "club:1:game", userIds: [ANA], message, padding: mebibyte });
    assert.equal(enqueue.status, 413);
    assert.deepEqual(await enqueue.json(), { error: "payload_too_large" });
    const reminder = await asService(h, "POST", "/v1/push/reminders", { meetingId: MEETING, padding: "x".repeat(129 * 1024) });
    assert.equal(reminder.status, 413);
    const subscribe = await asUser(h, ANA, "POST", "/v1/push/subscribe", { ...subscription(), padding: "x".repeat(17 * 1024) });
    assert.equal(subscribe.status, 413);
    const install = await asUser(h, ANA, "POST", "/v1/push/native-installations", { ...installation(), padding: "x".repeat(17 * 1024) });
    assert.equal(install.status, 413);
    const worker = await asService(h, "POST", "/v1/push/worker", { padding: "x".repeat(128 * 1024) }, PUSH_WORKER_SECRET);
    assert.equal(worker.status, 413);
    assert.equal(rows(h, "SELECT id FROM push_subscriptions").length + rows(h, "SELECT id FROM native_push_installations").length, 0);
  });
});

describe("POST /v1/push/worker", () => {
  it("runs one tick only with PUSH_WORKER_SECRET", async () => {
    const h = createHarness();
    assert.equal((await asService(h, "POST", "/v1/push/worker", undefined, PUSH_ENQUEUE_SECRET)).status, 401);
    const response = await asService(h, "POST", "/v1/push/worker", undefined, PUSH_WORKER_SECRET);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { reminders: 0, claimed: 0, sent: 0, retried: 0, failed: 0, dead: 0 });
    assert.equal(h.outbound.calls.length, 0);
  });
});
