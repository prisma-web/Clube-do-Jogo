import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { assertServiceToken, createHarness, MOBILE_CALLBACK, WEB_ORIGIN, type OutboundCall } from "./harness";
import { startRealtime, type PostgrestCall, type PostgrestReply, type RealtimeServer } from "./realtime-harness";

const DB_URL = "https://db.test/rest/v1";
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const mobileStart = { platform: "mobile", redirect_uri: MOBILE_CALLBACK, code_challenge: challenge, next: "/inicio" };
const ana = { sub: "google-ana", email: "ana@gmail.com", name: "Ana Souza", picture: "https://img.test/ana.png" };

function withPostgrest(respond: (call: OutboundCall) => Response | Promise<Response>) {
  const h = createHarness();
  Object.assign(h.env, { POSTGREST_URL: DB_URL });
  h.outbound.respond = respond;
  return h;
}

const profileCalls = (h: ReturnType<typeof createHarness>) => h.outbound.calls.filter((call) => call.url === `${DB_URL}/rpc/ensure_profile`);
const count = (h: ReturnType<typeof createHarness>, table: string) => h.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n;

describe("ensure_profile on the Google callback", () => {
  it("creates the profile with the service role and the Google name and picture before opening a session", async () => {
    const h = withPostgrest(() => Response.json({ id: "x", created: true }));
    const { response, refreshToken } = await h.signInWeb(ana);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `${WEB_ORIGIN}/inicio`);
    assert.ok(refreshToken);
    const [call] = profileCalls(h);
    const userId = String(h.sqlite.prepare("SELECT user_id FROM auth_identities WHERE google_sub = ?").get(ana.sub)?.user_id);
    assert.deepEqual(JSON.parse(String(call.init.body)), { p_user_id: userId, p_display_name: "Ana Souza", p_avatar_url: "https://img.test/ana.png" });
    await assertServiceToken(new Headers(call.init.headers).get("authorization"), await h.request("/.well-known/jwks.json"), h.now());
    assert.equal(call.init.method, "POST");
  });

  it("refuses a deleted account without opening a session", async () => {
    const h = withPostgrest(() => Response.json({ code: "42501", message: "Account deleted", details: null, hint: null }, { status: 403 }));
    const web = await h.signInWeb(ana);
    assert.equal(web.response.headers.get("location"), `${WEB_ORIGIN}/auth/auth-code-error?error=account_deleted`);
    assert.equal(web.refreshToken, "");
    const app = await h.signIn(ana, mobileStart);
    const location = new URL(app.headers.get("location") ?? "");
    assert.equal(location.searchParams.get("error"), "account_deleted");
    assert.equal(location.searchParams.has("code"), false);
    assert.equal(count(h, "auth_sessions"), 0);
    assert.equal(count(h, "auth_exchange_codes"), 0);
  });

  it("fails to the error redirect when Postgres is down or unreachable instead of stranding a profile-less user", async () => {
    for (const respond of [() => Response.json({ message: "unavailable" }, { status: 503 }), () => Promise.reject(new TypeError("network down"))]) {
      const h = withPostgrest(respond);
      const app = await h.signIn(ana, mobileStart);
      assert.equal(new URL(app.headers.get("location") ?? "").searchParams.get("error"), "profile_unavailable");
      assert.equal(count(h, "auth_sessions"), 0);
      assert.equal(count(h, "auth_exchange_codes"), 0);
    }
  });

  it("does not treat another permission error as a deleted account", async () => {
    const h = withPostgrest(() => Response.json({ code: "42501", message: "permission denied for function ensure_profile" }, { status: 403 }));
    const app = await h.signIn(ana, mobileStart);
    assert.equal(new URL(app.headers.get("location") ?? "").searchParams.get("error"), "profile_unavailable");
  });

  it("skips the profile call while Postgres is not configured", async () => {
    const h = createHarness();
    const { response } = await h.signInWeb(ana);
    assert.equal(response.headers.get("location"), `${WEB_ORIGIN}/inicio`);
    assert.equal(h.outbound.calls.length, 0);
  });
});

describe("POST /v1/auth/delete-account on Miniflare", () => {
  let rt: RealtimeServer;
  let ops: D1Database;
  let outcome: PostgrestReply;

  before(async () => {
    rt = await startRealtime();
    ops = (await rt.mf.getD1Database("OPS_DB")) as unknown as D1Database;
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(() => {
    outcome = { body: { user_id: "x", outcome: "deleted" } };
    rt.handlers.splice(0, rt.handlers.length, (call: PostgrestCall) => {
      if (call.method === "GET" && call.path === "club_memberships") return { body: [{ club_id: call.query.get("club_id")?.slice(3) }] };
      if (call.method === "POST" && call.path === "rpc/delete_user_account_data") return outcome;
      return undefined;
    });
  });

  const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
  const deletions = () => rt.calls.filter((call) => call.path === "rpc/delete_user_account_data");
  const rows = async (sql: string, ...params: unknown[]) => (await ops.prepare(sql).bind(...params).all()).results;

  async function seedPush(userId: string) {
    const now = Date.now();
    const statements = [
      ops.prepare("INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at, updated_at) VALUES (?1, ?2, ?3, 'k', 'a', ?4, ?4)").bind(randomUUID(), userId, `https://push.test/${randomUUID()}`, now),
      ops.prepare("INSERT INTO native_push_installations (id, user_id, installation_id, expo_push_token, platform, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'ios', ?5, ?5)").bind(randomUUID(), userId, randomUUID(), `ExponentPushToken[${randomUUID()}]`, now),
      ...["pending", "leased", "sent"].map((status) =>
        ops.prepare("INSERT INTO push_outbox (id, event_key, channel, user_id, target_id, payload_json, status, next_attempt_at, lease_token, created_at, updated_at) VALUES (?1, ?2, 'web', ?3, 't', '{}', ?4, ?5, ?6, ?5, ?5)").bind(randomUUID(), randomUUID(), userId, status, now, status === "leased" ? "lease" : null),
      ),
      ops.prepare("INSERT INTO meeting_reminders (id, meeting_id, club_id, user_id, remind_at, title, body, url, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 't', 'b', '/', ?5)").bind(randomUUID(), randomUUID(), randomUUID(), userId, now + 60_000),
      ops.prepare("INSERT INTO meeting_reminders (id, meeting_id, club_id, user_id, remind_at, title, body, url, created_at, sent_at) VALUES (?1, ?2, ?3, ?4, ?5, 't', 'b', '/', ?5, ?5)").bind(randomUUID(), randomUUID(), randomUUID(), userId, now),
    ];
    await ops.batch(statements);
  }

  async function pushState(userId: string) {
    return {
      subscriptions: (await rows("SELECT disabled_at FROM push_subscriptions WHERE user_id = ?1", userId)).map((row) => row.disabled_at !== null),
      installations: (await rows("SELECT disabled_at FROM native_push_installations WHERE user_id = ?1", userId)).map((row) => row.disabled_at !== null),
      outbox: (await rows("SELECT status, lease_token FROM push_outbox WHERE user_id = ?1 ORDER BY status", userId)).map((row) => `${row.status}:${row.lease_token ?? ""}`),
      reminders: (await rows("SELECT sent_at IS NOT NULL AS sent, canceled_at IS NOT NULL AS canceled FROM meeting_reminders WHERE user_id = ?1 ORDER BY sent", userId)).map((row) => `${row.sent}:${row.canceled}`),
    };
  }

  async function authState(userId: string) {
    return {
      identities: (await rows("SELECT 1 FROM auth_identities WHERE user_id = ?1", userId)).length,
      sessions: (await rows("SELECT 1 FROM auth_sessions WHERE user_id = ?1", userId)).length,
      used: (await rows("SELECT 1 FROM auth_used_refresh_tokens u JOIN auth_sessions s ON s.id = u.session_id WHERE s.user_id = ?1", userId)).length,
      codes: (await rows("SELECT 1 FROM auth_exchange_codes WHERE user_id = ?1", userId)).length,
      emailCodes: (await rows("SELECT 1 FROM auth_email_codes WHERE user_id = ?1", userId)).length,
    };
  }

  async function seedAuthExtras(userId: string, sessionId: string) {
    await ops.batch([
      ops.prepare("INSERT INTO auth_used_refresh_tokens (token_hash, session_id, used_at) VALUES (?1, ?2, ?3)").bind(randomUUID(), sessionId, new Date().toISOString()),
      ops.prepare("INSERT INTO auth_exchange_codes (code_hash, user_id, client_code_challenge, expires_at) VALUES (?1, ?2, 'c', ?3)").bind(randomUUID(), userId, new Date(Date.now() + 60_000).toISOString()),
      ops.prepare("INSERT INTO auth_email_codes (email_norm, user_id, code_hash, expires_at) VALUES (?1, ?2, 'h', ?3)").bind(`${userId}@example.com`, userId, new Date(Date.now() + 60_000).toISOString()),
    ]);
  }

  it("deletes the Postgres data, then the D1 auth and push state, clears the cookie and closes every realtime socket", async () => {
    const [club, user, other] = [randomUUID(), randomUUID(), randomUUID()];
    const a = await rt.session(user);
    const b = await rt.session(user);
    const bystander = await rt.session(other);
    await seedAuthExtras(user, a.sessionId);
    await seedAuthExtras(other, bystander.sessionId);
    assert.deepEqual(await authState(user), { identities: 1, sessions: 2, used: 1, codes: 1, emailCodes: 1 });
    await seedPush(user);
    await seedPush(other);
    const sockets = [await rt.connect(user, { scope: "user" }, {}, a.headers), await rt.connect(user, { scope: "club", clubId: club }, {}, b.headers)];
    const otherSocket = await rt.connect(other, { scope: "club", clubId: club }, {}, bystander.headers);
    await tick();

    const response = await rt.post("/v1/auth/delete-account", {}, a.headers);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { user_id: user, outcome: "deleted" });
    assert.match(response.headers.get("set-cookie") ?? "", /__Host-refresh_token=;.*Max-Age=0/);

    const [call] = deletions();
    assert.deepEqual(call.body, { p_user_id: user });
    await assertServiceToken(call.authorization, await rt.mf.dispatchFetch("https://api.test/.well-known/jwks.json"));
    assert.deepEqual(await authState(user), { identities: 0, sessions: 0, used: 0, codes: 0, emailCodes: 0 });
    assert.deepEqual(await pushState(user), {
      subscriptions: [true],
      installations: [true],
      outbox: ["canceled:", "canceled:", "sent:"],
      reminders: ["0:1", "1:0"],
    });
    for (const socket of sockets) assert.deepEqual(await socket.waitClosed(), { code: 4001, reason: "logged_out" });

    assert.deepEqual(await authState(other), { identities: 1, sessions: 1, used: 1, codes: 1, emailCodes: 1 });
    assert.deepEqual(await pushState(other), {
      subscriptions: [false],
      installations: [false],
      outbox: ["leased:lease", "pending:", "sent:"],
      reminders: ["0:0", "1:0"],
    });
    await tick(150);
    assert.equal(otherSocket.closed(), null);
    otherSocket.close();
    assert.equal((await rt.post("/v1/auth/refresh", { refresh_token: a.refreshToken })).status, 401);
  });

  it("returns the anonymized outcome with what Postgres kept", async () => {
    const user = randomUUID();
    const session = await rt.session(user);
    outcome = { body: { user_id: user, outcome: "anonymized", kept_for: ["public.club_audit.actor_id"] } };
    const response = await rt.post("/v1/auth/delete-account", {}, session.headers);
    assert.deepEqual(await response.json(), { user_id: user, outcome: "anonymized", kept_for: ["public.club_audit.actor_id"] });
    assert.equal((await authState(user)).identities, 0);
  });

  it("leaves D1 and the sockets untouched when Postgres refuses, and relays the refusal", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const session = await rt.session(user);
    await seedPush(user);
    const socket = await rt.connect(user, { scope: "club", clubId: club }, {}, session.headers);
    const refusal = { code: "P0001", message: "Transfer club ownership before deleting the account: clube", details: null, hint: null };
    outcome = { status: 400, body: refusal };
    const before = { auth: await authState(user), push: await pushState(user) };
    const response = await rt.post("/v1/auth/delete-account", {}, session.headers);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), refusal);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual({ auth: await authState(user), push: await pushState(user) }, before);
    await tick(150);
    assert.equal(socket.closed(), null);
    socket.close();
  });

  it("answers 502 without touching D1 when Postgres replies with something unexpected", async () => {
    const user = randomUUID();
    const session = await rt.session(user);
    outcome = { body: { user_id: user } };
    assert.equal((await rt.post("/v1/auth/delete-account", {}, session.headers)).status, 502);
    assert.equal((await authState(user)).sessions, 1);
  });

  it("refuses a revoked session and a cookie sent from another origin before calling Postgres", async () => {
    const user = randomUUID();
    const session = await rt.session(user);
    const sent = deletions().length;
    await ops.prepare("UPDATE auth_sessions SET revoked_at = ?1 WHERE id = ?2").bind(new Date().toISOString(), session.sessionId).run();
    assert.equal((await rt.post("/v1/auth/delete-account", {}, session.headers)).status, 401);
    const fresh = await rt.session(randomUUID());
    const crossSite = await rt.post("/v1/auth/delete-account", {}, { ...fresh.headers, cookie: "__Host-refresh_token=abc", origin: "https://evil.test" });
    assert.equal(crossSite.status, 403);
    assert.equal((await rt.post("/v1/auth/delete-account", {})).status, 401);
    assert.equal(deletions().length, sent);
  });
});

describe("POST /v1/auth/delete-account before migration 0003", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime();
    rt.handlers.push((call) => (call.path === "rpc/delete_user_account_data" ? { body: { outcome: "deleted" } } : undefined));
    await (await rt.mf.getD1Database("OPS_DB")).prepare("DROP TABLE auth_email_codes").run();
  });
  after(async () => {
    await rt.dispose();
  });

  it("still finishes the deletion Postgres already did", async () => {
    const user = randomUUID();
    const session = await rt.session(user);
    const response = await rt.post("/v1/auth/delete-account", {}, session.headers);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { user_id: user, outcome: "deleted" });
    const ops = await rt.mf.getD1Database("OPS_DB");
    assert.equal(await ops.prepare("SELECT user_id FROM auth_identities WHERE user_id = ?1").bind(user).first(), null);
    assert.equal((await rt.post("/v1/auth/refresh", { refresh_token: session.refreshToken })).status, 401);
  });
});

describe("POST /v1/auth/delete-account without POSTGREST_URL", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime({ bindings: { POSTGREST_URL: "" } });
  });
  after(async () => {
    await rt.dispose();
  });

  it("answers 503 and keeps the account", async () => {
    const user = randomUUID();
    const session = await rt.session(user);
    assert.equal((await rt.post("/v1/auth/delete-account", {}, session.headers)).status, 503);
    assert.equal(rt.calls.length, 0);
  });
});
