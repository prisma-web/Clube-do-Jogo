import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { MEETING_REMINDER_RULES } from "@clube-do-jogo/domain/meetings";
import { PUSH_WORKER_SECRET } from "./harness";
import { POSTGREST_URL, startRealtime, type PostgrestCall, type PostgrestReply, type RealtimeServer } from "./realtime-harness";

const NEON = new URL(POSTGREST_URL).host;
const EXPO = "exp.host";
const TICK = "*/5 * * * *";
const DAILY = "0 6 * * *";
const DAY = 24 * 60 * 60_000;
const IDLE_TICKS = 12;

type Job = { job_id: string; recipient_user_id: string; club_id: string; event_key: string; message: Record<string, unknown>; attempt: number; state: "user_pending" | "user_sending" | "sent"; lease_until: number };
const LEASE = 5 * 60_000;
type Route = PostgrestReply | ((call: PostgrestCall) => PostgrestReply | undefined);
type SentPush = { to: string; title: string; data: { url: string; tag: string } };

async function until(check: () => Promise<boolean> | boolean, what: string) {
  const deadline = Date.now() + 5_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("Neon wakes", () => {
  let rt: RealtimeServer;
  let jobs: Job[];
  let routes: Record<string, Route>;

  before(async () => {
    rt = await startRealtime({ bindings: { EXPO_PROJECT_ID: "expo-project", PUSH_WORKER_SECRET } });
  });
  after(async () => {
    await rt.dispose();
  });

  beforeEach(async () => {
    jobs = [];
    routes = {};
    for (const table of ["neon_wakes", "push_outbox", "native_push_installations"]) await rt.ops.prepare(`DELETE FROM ${table}`).run();
    rt.calls.length = 0;
    rt.handlers.splice(0, rt.handlers.length, (call) => {
      if (call.host === EXPO) return { body: { data: (call.body as unknown[]).map(() => ({ status: "ok", id: randomUUID() })) } };
      const route = routes[`${call.method} ${call.path}`];
      if (route) return typeof route === "function" ? route(call) : route;
      if (call.path === "club_memberships") return { body: [{ club_id: call.query.get("club_id")?.slice(3) }] };
      if (call.path === "rpc/claim_due_meeting_reminders") return { body: 0 };
      if (call.path === "rpc/claim_user_push_jobs") {
        const claimed = jobs.filter((job) => job.state === "user_pending" || (job.state === "user_sending" && job.lease_until < Date.now()));
        for (const job of claimed) Object.assign(job, { state: "user_sending", lease_until: Date.now() + LEASE });
        return { body: claimed.map((job) => ({ ...job, state: undefined, lease_until: undefined })) };
      }
      if (call.method === "GET" && call.path === "notification_outbox") {
        assert.equal(call.query.get("state"), "in.(user_pending,user_retry,user_sending)");
        return { body: jobs.filter((job) => job.state !== "sent").map((job) => ({ id: job.job_id })) };
      }
      if (call.method === "PATCH" && call.path === "notification_outbox") {
        const ids = call.query.get("id") ?? "";
        for (const job of jobs) if (ids.includes(job.job_id) && job.state === "user_sending") job.state = (call.body as { state: "sent" }).state;
        return { status: 204 };
      }
      return call.method === "GET" ? { body: [] } : undefined;
    });
  });

  const neonCalls = () => rt.calls.filter((call) => call.host === NEON).map((call) => `${call.method} ${call.path}`);
  const sent = () => rt.calls.filter((call) => call.host === EXPO).flatMap((call) => call.body as SentPush[]);
  const wakes = async () => (await rt.ops.prepare("SELECT id, due_at, attempts FROM neon_wakes ORDER BY due_at").all<{ id: string; due_at: number; attempts: number }>()).results;
  const makeDue = () => rt.ops.prepare("UPDATE neon_wakes SET due_at = ?1").bind(Date.now() - 1_000).run();
  const write = async (userId: string, path: string, action: string, args: Record<string, unknown>) =>
    rt.post(`/v1/realtime/writes/${path}`, { action, args }, await rt.bearer(userId));

  async function phone(userId: string) {
    const token = `ExponentPushToken[${randomUUID()}]`;
    await rt.ops
      .prepare("INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at) VALUES (?1, ?2, ?1, ?3, 'ios', 0, 0)")
      .bind(randomUUID(), userId, token)
      .run();
    return token;
  }

  function job(recipient: string, kind: string): Job {
    const notification = randomUUID();
    return {
      job_id: randomUUID(),
      recipient_user_id: recipient,
      club_id: randomUUID(),
      event_key: `user:${notification}`,
      message: { type: "user", kind, title: kind, body: "corpo", url: "/c/clube", tag: `club:1:${kind}` },
      attempt: 1,
      state: "user_pending",
      lease_until: 0,
    };
  }

  const meetingRow = (id: string, startsAt: number, status = "scheduled") => ({ id, club_id: randomUUID(), status, starts_at: new Date(startsAt).toISOString() });

  it(`keeps ${IDLE_TICKS} idle ticks in a row away from Neon and from the push services`, async () => {
    const member = randomUUID();
    await phone(member);
    const meeting = meetingRow(randomUUID(), Date.now() + 10 * DAY);
    routes = { "POST rpc/create_club_meeting": { body: meeting }, "GET club_meetings": { body: [meeting] } };
    assert.equal((await write(member, "club-meetings", "create", { target_club: meeting.club_id, meeting_mode: "online" })).status, 200);
    await until(async () => (await wakes()).length === MEETING_REMINDER_RULES.length && (await wakes()).every((wake) => wake.id.startsWith("meeting:")), "only reminder wakes");

    rt.calls.length = 0;
    for (let n = 0; n < IDLE_TICKS; n += 1) assert.equal((await rt.cron(TICK)).outcome, "ok");
    assert.deepEqual(rt.calls.map((call) => `${call.method} ${call.host}/${call.path}`), []);
  });

  const ids = () => ({ club: randomUUID(), target: randomUUID() });
  const PRODUCERS: Array<{ name: string; path: string; action: string; rpc: string; args: (id: ReturnType<typeof ids>) => Record<string, unknown>; reply?: (id: ReturnType<typeof ids>) => unknown }> = [
    { name: "message_mention, message_reply and message_new of a cycle", path: "cycle-comments", action: "create", rpc: "post_thread_message", args: ({ target }) => ({ thread_id: target, message_body: "Oi" }) },
    { name: "message_mention, message_reply and message_new of a meeting", path: "club-messages", action: "create", rpc: "post_thread_message", args: ({ target }) => ({ thread_id: target, message_body: "Oi" }) },
    { name: "meeting_proposed, meeting_created and meeting_scheduled", path: "club-meetings", action: "create", rpc: "create_club_meeting", args: ({ club }) => ({ target_club: club, meeting_mode: "online", meeting_game: "next" }) },
    { name: "meeting_created on approval", path: "club-meetings", action: "approve", rpc: "approve_club_meeting", args: ({ target }) => ({ target_meeting: target }) },
    { name: "meeting_scheduled on decision", path: "club-meetings", action: "decide", rpc: "decide_club_meeting", args: ({ target }) => ({ target_meeting: target }) },
    { name: "meeting_changed", path: "club-meetings", action: "update", rpc: "update_club_meeting", args: ({ target }) => ({ target_meeting: target, changes: { mode: "online" } }) },
    { name: "meeting_cancelled", path: "club-meetings", action: "cancel", rpc: "cancel_club_meeting", args: ({ target }) => ({ target_meeting: target }) },
    { name: "meeting_changed when the waiting game arrives", path: "club-cycles", action: "set-game", rpc: "set_scoped_club_game", args: ({ club }) => ({ target_club: club, selected_game_id: "game", mode: "current" }) },
    { name: "invite_accepted by hash", path: "club-memberships", action: "join", rpc: "accept_club_invite_outcome", args: () => ({ invite_hash: "hash" }), reply: ({ club }) => ({ club_id: club, changed: true }) },
    { name: "invite_accepted by link or code", path: "club-memberships", action: "redeem", rpc: "redeem_club_invite", args: () => ({ token_or_code: "K7QXM2PA" }), reply: ({ club }) => ({ club_id: club, slug: "clube", name: "Clube", joined: true, already_member: false }) },
    { name: "votes_revealed", path: "club-settings", action: "reveal", rpc: "set_club_votes_revealed", args: ({ club }) => ({ target_club: club, revealed: true }), reply: () => ({ state: "revealed" }) },
  ];

  for (const { name, path, action, rpc, args, reply } of PRODUCERS) {
    it(`delivers ${name} once, at the moment of the write`, async () => {
      const id = ids();
      const recipient = randomUUID();
      const token = await phone(recipient);
      const queued = job(recipient, rpc);
      const meeting = { id: id.target, club_id: id.club, status: "planning", starts_at: null };
      routes = {
        [`POST rpc/${rpc}`]: () => {
          jobs.push(queued);
          return { body: reply?.(id) ?? { id: id.target } };
        },
        "GET club_meetings": { body: [meeting] },
      };
      const response = await write(randomUUID(), path, action, args(id));
      assert.equal(response.status, 200, await response.text());
      await until(() => sent().length > 0, "the push");
      assert.deepEqual(sent().map(({ to, title, data }) => ({ to, title, data })), [{ to: token, title: rpc, data: { url: "/c/clube", tag: `club:1:${rpc}` } }]);
      await until(async () => (await wakes()).length === 0, "the write wake to go");
      assert.equal(queued.state, "sent");

      jobs[0].state = "user_pending";
      await rt.ops.prepare("INSERT INTO neon_wakes (id, due_at) VALUES ('write:again', 0)").run();
      await rt.cron(TICK);
      assert.equal(jobs[0].state, "sent");
      assert.equal(sent().length, 1, "the same notification claimed twice must not be sent twice");
    });
  }

  it("leaves no wake behind a write Postgres refused", async () => {
    routes = { "POST rpc/post_thread_message": { status: 403, body: { code: "42501", message: "Membership required" } } };
    assert.equal((await write(randomUUID(), "cycle-comments", "create", { thread_id: randomUUID(), message_body: "Oi" })).status, 403);
    await until(async () => (await wakes()).length === 0, "the wake to go");
    assert.deepEqual(neonCalls(), ["POST rpc/post_thread_message"]);
  });

  it("drains later, once, what a write could not drain, and then lets Neon sleep", async () => {
    const recipient = randomUUID();
    await phone(recipient);
    const queued = job(recipient, "message_new");
    routes = {
      "POST rpc/post_thread_message": () => {
        jobs.push(queued);
        return { body: { id: randomUUID() } };
      },
      "POST rpc/claim_user_push_jobs": { status: 503, body: { message: "asleep" } },
    };
    assert.equal((await write(randomUUID(), "cycle-comments", "create", { thread_id: randomUUID(), message_body: "Oi" })).status, 200);
    await until(() => neonCalls().includes("POST rpc/claim_user_push_jobs"), "the failed drain");
    assert.equal((await wakes()).length, 1);

    await makeDue();
    await rt.cron(TICK);
    const [postponed] = await wakes();
    assert.equal(postponed.attempts, 1);
    assert.ok(postponed.due_at > Date.now(), "a failed wake waits before it tries again");

    rt.calls.length = 0;
    await rt.cron(TICK);
    assert.deepEqual(neonCalls(), [], "a postponed wake is not due yet");

    delete routes["POST rpc/claim_user_push_jobs"];
    await makeDue();
    await rt.cron(TICK);
    assert.deepEqual(sent().map(({ title }) => title), ["message_new"]);
    assert.deepEqual(await wakes(), []);

    rt.calls.length = 0;
    await rt.cron(TICK);
    assert.deepEqual(rt.calls, []);
  });

  const leaseOf = (dead: Job) => Object.assign(dead, { state: "user_sending", lease_until: Date.now() + LEASE });

  it("keeps a wake while a dead isolate still holds the lease of its notice, and sends it once the lease ends", async () => {
    const recipient = randomUUID();
    await phone(recipient);
    const abandoned = leaseOf(job(recipient, "meeting_reminder"));
    jobs.push(abandoned);
    await rt.ops.prepare("INSERT INTO neon_wakes (id, due_at) VALUES ('write:dead', 0)").run();

    await rt.cron(TICK);
    assert.deepEqual(sent(), []);
    const [kept] = await wakes();
    assert.equal(kept?.id, "write:dead", "0 claimable rows is not a drained queue");
    assert.ok(kept.due_at >= abandoned.lease_until - 5_000, "the next try comes when the lease has run out");

    abandoned.lease_until = Date.now() - 1;
    await makeDue();
    await rt.cron(TICK);
    assert.deepEqual(sent().map(({ title }) => title), ["meeting_reminder"]);
    assert.deepEqual(await wakes(), []);
  });

  it("does not clear the wake of a write whose notice a dead isolate had claimed", async () => {
    const recipient = randomUUID();
    await phone(recipient);
    routes = {
      "POST rpc/post_thread_message": () => {
        jobs.push(leaseOf(job(recipient, "message_new")));
        return { body: { id: randomUUID() } };
      },
    };
    assert.equal((await write(randomUUID(), "cycle-comments", "create", { thread_id: randomUUID(), message_body: "Oi" })).status, 200);
    await until(() => neonCalls().includes("GET notification_outbox"), "the drain to look at what is left");
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual((await wakes()).map((wake) => wake.id.split(":")[0]), ["write"]);

    jobs[0].lease_until = 0;
    await makeDue();
    await rt.cron(TICK);
    assert.deepEqual(sent().map(({ title }) => title), ["message_new"]);
    assert.deepEqual(await wakes(), []);
  });

  for (const [name, run] of [
    ["daily sync", () => rt.cron(DAILY)],
    ["reconcile", () => rt.post("/v1/push/reconcile", {}, { authorization: `Bearer ${PUSH_WORKER_SECRET}` })],
  ] as const)
    it(`leaves a wake behind a ${name} that could not close what it found`, async () => {
      jobs.push(leaseOf(job(randomUUID(), "message_new")));
      await run();
      assert.deepEqual((await wakes()).map((wake) => wake.id.split(":")[0]), ["sync"]);
    });

  it("keeps the wake of a write whose outcome is unknown", async () => {
    routes = { "POST rpc/post_thread_message": { status: 504, body: { message: "timeout" } } };
    assert.equal((await write(randomUUID(), "cycle-comments", "create", { thread_id: randomUUID(), message_body: "Oi" })).status, 504);
    assert.deepEqual((await wakes()).map((wake) => wake.id.split(":")[0]), ["write"]);
  });

  it("gives up a wake after a day of failures instead of waking Neon for ever", async () => {
    routes = { "POST rpc/claim_due_meeting_reminders": { status: 503, body: {} } };
    await rt.ops.prepare("INSERT INTO neon_wakes (id, due_at) VALUES ('write:lost', 0)").run();
    let waited = 0;
    for (let n = 0; n < 50 && (await wakes()).length; n += 1) {
      const [{ due_at }] = await wakes();
      waited += Math.max(0, due_at - Date.now());
      await makeDue();
      await rt.cron(TICK);
    }
    assert.deepEqual(await wakes(), []);
    assert.ok(waited > 20 * 60 * 60_000 && waited < 30 * 60 * 60_000, `gave up after ${waited / 3_600_000} h`);
  });

  it("wakes Neon at each time a scheduled meeting reminds someone, and again at the new times when it moves", async () => {
    const meeting = meetingRow(randomUUID(), Date.now() + 8 * DAY);
    const times = (startsAt: string) => MEETING_REMINDER_RULES.map((rule) => Date.parse(startsAt) - rule.leadMs).sort((a, b) => a - b);
    routes = { "POST rpc/decide_club_meeting": { body: meeting }, "GET club_meetings": () => ({ body: [meeting] }), "POST rpc/update_club_meeting": { body: meeting }, "POST rpc/set_meeting_rsvp": { body: {} } };
    await write(randomUUID(), "club-meetings", "decide", { target_meeting: meeting.id });
    const due = async () => (await wakes()).map((wake) => wake.due_at);
    await until(async () => (await due()).length === 5, "the reminder wakes");
    const before = times(meeting.starts_at);
    assert.deepEqual(await due(), before);

    await write(randomUUID(), "club-meetings", "rsvp", { target_meeting: meeting.id, rsvp_status: "going" });
    meeting.starts_at = new Date(Date.parse(meeting.starts_at) + 2 * DAY + 60_000).toISOString();
    await write(randomUUID(), "club-meetings", "update", { target_meeting: meeting.id, changes: { starts_at: meeting.starts_at } });
    await until(async () => (await due()).length === 10, "the new reminder wakes");
    assert.deepEqual(await due(), [...before, ...times(meeting.starts_at)].sort((a, b) => a - b));
  });

  it("turns a due reminder into one push and a live bell row for the member with the app open", async () => {
    const member = randomUUID();
    await phone(member);
    const notification = randomUUID();
    const meeting = meetingRow(randomUUID(), Date.now() + 3 * 60 * 60_000);
    let claims = 0;
    routes = {
      "POST rpc/claim_due_meeting_reminders": (call) => {
        claims += 1;
        assert.ok(Math.abs(Date.parse((call.body as { as_of: string }).as_of) - Date.now()) < 5_000);
        if (claims > 1) return { body: 0 };
        jobs.push({ ...job(member, "meeting_reminder"), event_key: `user:${notification}` });
        return { body: 1 };
      },
      "GET user_notifications": (call) => (call.query.get("kind") === "in.(meeting_reminder,meeting_rsvp_reminder)" ? { body: [{ id: notification, user_id: member }] } : { status: 400 }),
      "GET club_meetings": { body: [meeting] },
    };
    const bell = await rt.connect(member, { scope: "user" });
    await rt.ops.prepare("INSERT INTO neon_wakes (id, due_at) VALUES (?1, ?2)").bind(`meeting:${meeting.id}:1`, Date.now() - 1_000).run();

    await rt.cron(TICK);
    assert.deepEqual((await bell.nextChange())?.new, { id: notification, user_id: member });
    assert.deepEqual(sent().map(({ title }) => title), ["meeting_reminder"]);

    rt.calls.length = 0;
    await rt.cron(TICK);
    assert.deepEqual(neonCalls(), []);
    assert.equal(bell.changes().length, 1);
    bell.close();
  });

  it("rebuilds the reminder wakes a write failed to store", async () => {
    const meeting = meetingRow(randomUUID(), Date.now() + 8 * DAY);
    let readable = false;
    routes = { "POST rpc/approve_club_meeting": { body: meeting }, "GET club_meetings": () => (readable ? { body: [meeting] } : { status: 503 }) };
    await write(randomUUID(), "club-meetings", "approve", { target_meeting: meeting.id });
    await until(() => neonCalls().includes("GET club_meetings"), "the failed read");
    await until(() => neonCalls().includes("POST rpc/claim_user_push_jobs"), "the drain");
    assert.deepEqual((await wakes()).map((wake) => wake.id.split(":")[0]), ["write"]);

    readable = true;
    await makeDue();
    await rt.cron(TICK);
    assert.deepEqual((await wakes()).map((wake) => wake.id.split(":")[0]), Array(5).fill("meeting"));
  });

  it("rebuilds every wake on demand for the cutover, and once a day", async () => {
    const meeting = meetingRow(randomUUID(), Date.now() + 8 * DAY);
    routes = { "GET club_meetings": { body: [meeting] } };
    assert.equal((await rt.post("/v1/push/reconcile", {})).status, 401);
    const response = await rt.post("/v1/push/reconcile", {}, { authorization: `Bearer ${PUSH_WORKER_SECRET}` });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { reminders: 0, queued: 0, waiting: false });
    assert.equal((await wakes()).length, 5);

    await rt.ops.prepare("DELETE FROM neon_wakes").run();
    assert.equal((await rt.cron(DAILY)).outcome, "ok");
    assert.equal((await wakes()).length, 5);
  });
});
