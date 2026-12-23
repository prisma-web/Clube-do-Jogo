import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { POSTGREST_URL, startRealtime, type PostgrestReply, type RealtimeServer } from "./realtime-harness";

const NEON = new URL(POSTGREST_URL).host;
const DAILY = "0 22 * * *";
const RPC = "rpc/pending_vote_reminders";

type Queued = { event_key: string; user_id: string; channel: string; payload: { title: string; body: string; url: string; tag: string } };

describe("daily vote reminder", () => {
  let rt: RealtimeServer;
  let reply: PostgrestReply;

  before(async () => {
    rt = await startRealtime({ bindings: { EXPO_PROJECT_ID: "expo-project" } });
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(async () => {
    reply = { body: [] };
    for (const table of ["push_outbox", "native_push_installations", "push_subscriptions"]) await rt.ops.prepare(`DELETE FROM ${table}`).run();
    rt.calls.length = 0;
    rt.handlers.splice(0, rt.handlers.length, (call) => (call.path === RPC ? reply : undefined));
  });

  const asked = () => rt.calls.filter((call) => call.host === NEON).map((call) => (call.body as { target_users: string[] }).target_users);

  async function phone(userId: string, disabledAt: number | null = null) {
    await rt.ops
      .prepare("INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at, disabled_at) VALUES (?1, ?2, ?1, ?3, 'ios', 0, 0, ?4)")
      .bind(randomUUID(), userId, `ExponentPushToken[${randomUUID()}]`, disabledAt)
      .run();
  }

  async function browser(userId: string) {
    await rt.ops
      .prepare("INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at, updated_at) VALUES (?1, ?2, ?3, 'key', 'auth', 0, 0)")
      .bind(randomUUID(), userId, `https://push.test/${randomUUID()}`)
      .run();
  }

  async function queue(): Promise<Queued[]> {
    const { results } = await rt.ops.prepare("SELECT event_key, user_id, channel, payload_json FROM push_outbox ORDER BY user_id, channel").all<{ event_key: string; user_id: string; channel: string; payload_json: string }>();
    return results.map(({ payload_json, ...row }) => ({ ...row, payload: JSON.parse(payload_json) }));
  }

  it("tells each member once a day, on every device, how many games wait for a vote", async () => {
    const [one, many] = [randomUUID(), randomUUID()].sort();
    await phone(one);
    await browser(one);
    await phone(many);
    reply = {
      body: [
        { user_id: one, pending: 1, clubs: 1, club_name: "Turma", club_slug: "turma" },
        { user_id: many, pending: 7, clubs: 2, club_name: null, club_slug: null },
      ],
    };
    assert.equal((await rt.cron(DAILY)).outcome, "ok");
    assert.deepEqual(asked().map((users) => [...users].sort()), [[one, many]]);
    const rows = await queue();
    assert.deepEqual(rows.map(({ user_id, channel }) => [user_id, channel]), [[one, "expo"], [one, "web"], [many, "expo"]]);
    assert.deepEqual(rows[0].payload, { title: "Você tem 1 jogo pendente de votar", body: "Turma", url: "/c/turma?aba=votacao&rapida=iniciar", tag: "pending-votes" });
    assert.deepEqual(rows[1].payload, rows[0].payload);
    assert.deepEqual(rows[2].payload, { title: "Você tem 7 jogos pendentes de votar", body: "Em 2 clubes", url: "/inicio", tag: "pending-votes" });
    assert.match(rows[0].event_key, /^pending-votes:\d{4}-\d{2}-\d{2}$/);

    await rt.cron(DAILY);
    assert.equal((await queue()).length, 3, "a second run on the same day adds nothing");
  });

  it("does not open Neon when nobody has a device to notify", async () => {
    await phone(randomUUID(), 1);
    assert.equal((await rt.cron(DAILY)).outcome, "ok");
    assert.deepEqual(rt.calls, []);
  });

  it("queues nothing when nobody has a vote pending", async () => {
    await phone(randomUUID());
    assert.equal((await rt.cron(DAILY)).outcome, "ok");
    assert.equal(asked().length, 1);
    assert.deepEqual(await queue(), []);
  });

  it("fails loudly when Postgres does not answer", async () => {
    await phone(randomUUID());
    reply = { status: 404, body: { message: "no function" } };
    assert.notEqual((await rt.cron(DAILY)).outcome, "ok");
    assert.equal(asked().length, 1);
    assert.deepEqual(await queue(), []);
  });
});
