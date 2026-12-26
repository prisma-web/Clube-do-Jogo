import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Env } from "../src/env";
import { base64url } from "../src/crypto";
import { AUTH_EXP_CAP_MS, mintTicket, TICKET_HKDF_INFO, TICKET_TTL_SECONDS, verifyTicket } from "../src/realtime/ticket";
import { assertServiceToken, createHarness, WEB_ORIGIN } from "./harness";
import {
  BROADCAST_SECRET,
  callerOf,
  ownMembership,
  startRealtime,
  TOKEN_ENV,
  type ChangeFrame,
  type PostgrestCall,
  type PostgrestReply,
  type RealtimeServer,
  type TestSocket,
} from "./realtime-harness";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const GOTY_CATEGORY = "tga2026:innovation-in-accessibility";
const GOTY_NOMINEE = "tga2026:innovation-in-accessibility:assassins-creed-black-flag-resynced";
const SESSION = { sessionId: "session-1", authExpiresAt: Number.MAX_SAFE_INTEGER };
const SECRET_ENV = { ...TOKEN_ENV, REALTIME_TICKET_SECRET: "ticket-secret-0123456789abcdef" } as Env;

function claimsOf(ticket: string) {
  return JSON.parse(Buffer.from(ticket.split(".")[0], "base64url").toString()) as Record<string, unknown>;
}

describe("realtime tickets", () => {
  const user = randomUUID();
  const club = randomUUID();

  it("signs a 60 s ticket that verifies only for its scope and target", async () => {
    const { ticket, claims } = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "club", target: club }, NOW);
    assert.equal(claims.exp, NOW / 1000 + TICKET_TTL_SECONDS);
    assert.equal(claims.sid, "session-1");
    assert.equal(claims.iat, NOW);
    assert.equal(claims.authExp, NOW + AUTH_EXP_CAP_MS);
    assert.deepEqual(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "club", target: club }), claims);
    assert.deepEqual(await verifyTicket(TOKEN_ENV, ticket, NOW + 59_000, { scope: "club", target: club.toUpperCase() }), claims);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW + 60_000, { scope: "club", target: club }), null);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "club", target: randomUUID() }), null);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "user", target: club }), null);
  });

  it("refuses tampered payloads, signatures and tickets minted too far ahead", async () => {
    const { ticket } = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "club", target: club }, NOW);
    const [payload, signature] = ticket.split(".");
    const forged = base64url(new TextEncoder().encode(JSON.stringify({ ...claimsOf(ticket), sub: randomUUID() })));
    const flipped = `${signature.slice(0, -2)}${signature.endsWith("AA") ? "BB" : "AA"}`;
    for (const bad of [`${forged}.${signature}`, `${payload}.${flipped}`, `${payload}.`, payload, `${ticket}.x`, "", "a".repeat(2000)]) {
      assert.equal(await verifyTicket(TOKEN_ENV, bad, NOW, { scope: "club", target: club }), null, bad.slice(0, 40));
    }
    const future = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "club", target: club }, NOW + 120_000);
    assert.equal(await verifyTicket(TOKEN_ENV, future.ticket, NOW, { scope: "club", target: club }), null);
  });

  it("derives its key with HKDF from the JWT key, or uses REALTIME_TICKET_SECRET, never the raw JWT key", async () => {
    const derived = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "user", target: user }, NOW);
    const secret = await mintTicket(SECRET_ENV, { ...SESSION, userId: user, scope: "user", target: user }, NOW);
    assert.equal(await verifyTicket(SECRET_ENV, derived.ticket, NOW, { scope: "user", target: user }), null);
    assert.equal(await verifyTicket(TOKEN_ENV, secret.ticket, NOW, { scope: "user", target: user }), null);
    assert.ok(await verifyTicket(SECRET_ENV, secret.ticket, NOW, { scope: "user", target: user }));

    const payload = derived.ticket.split(".")[0];
    const encoder = new TextEncoder();
    const rawKey = await crypto.subtle.importKey("raw", encoder.encode(TOKEN_ENV.JWT_SIGNING_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const rawSigned = `${payload}.${base64url(new Uint8Array(await crypto.subtle.sign("HMAC", rawKey, encoder.encode(payload))))}`;
    assert.equal(await verifyTicket(TOKEN_ENV, rawSigned, NOW, { scope: "user", target: user }), null);
    assert.equal(TICKET_HKDF_INFO, "clube-do-jogo:realtime-ticket:v1");
  });

  it("carries the caller's session and an authorization expiry capped at 15 minutes", async () => {
    const short = await mintTicket(TOKEN_ENV, { userId: user, sessionId: "s-short", authExpiresAt: NOW + 90_000, scope: "user", target: user }, NOW);
    assert.equal(short.claims.authExp, NOW + 90_000);
    assert.equal(short.claims.sid, "s-short");
    const long = await mintTicket(TOKEN_ENV, { userId: user, sessionId: "s-long", authExpiresAt: NOW + 3_600_000, scope: "user", target: user }, NOW);
    assert.equal(long.claims.authExp, NOW + AUTH_EXP_CAP_MS);
    const body = claimsOf(long.ticket);
    for (const forged of [{ ...body, authExp: NOW + AUTH_EXP_CAP_MS + 1 }, { ...body, sid: "" }, { ...body, sid: undefined }, { ...body, iat: "now" }]) {
      const payload = base64url(new TextEncoder().encode(JSON.stringify(forged)));
      assert.equal(await verifyTicket(TOKEN_ENV, `${payload}.${long.ticket.split(".")[1]}`, NOW, { scope: "user", target: user }), null);
    }
  });

  it("refuses a user ticket whose target is not its subject, even when correctly signed", async () => {
    const forged = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "user", target: randomUUID() }, NOW);
    assert.equal(await verifyTicket(TOKEN_ENV, forged.ticket, NOW, { scope: "user", target: String(forged.claims.target) }), null);
  });

  it("accepts goty editions 2020 to 2100 only", async () => {
    const good = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "goty", target: "2026" }, NOW);
    assert.ok(await verifyTicket(TOKEN_ENV, good.ticket, NOW, { scope: "goty", target: "2026" }));
    const bad = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "goty", target: "2101" }, NOW);
    assert.equal(await verifyTicket(TOKEN_ENV, bad.ticket, NOW, { scope: "goty", target: "2101" }), null);
  });
});

type Membership = (call: PostgrestCall) => boolean;

function serve(rt: RealtimeServer, routes: Record<string, PostgrestReply | ((call: PostgrestCall) => PostgrestReply | Promise<PostgrestReply | undefined> | undefined)>, member: Membership = () => true) {
  rt.handlers.splice(0, rt.handlers.length, (call) => {
    if (call.method === "GET" && call.path === "club_memberships" && callerOf(call)) return { body: member(call) ? ownMembership(call) : [] };
    const route = routes[`${call.method} ${call.path}`];
    return typeof route === "function" ? route(call) : route;
  });
}

function threadItem(fields: Record<string, unknown>) {
  return {
    thread_kind: "cycle", parent_id: null, body: "o final é triste", mentioned_user_ids: [], created_at: "2026-12-22T12:00:00.123456+00:00", edited_at: null, deleted_at: null,
    spoiler: true, spoiler_hint: "final", game_id: null, author: { id: fields.user_id, name: "Ana", avatar_url: null, avatar_crop: null }, parent: null, reactions: [], ...fields,
  };
}

async function quiet(...sockets: TestSocket[]) {
  await new Promise((resolve) => setTimeout(resolve, 250));
  return sockets.map((socket) => socket.changes().length);
}

describe("realtime on Miniflare", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime();
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(() => serve(rt, {}));

  const internal = (body: unknown, secret = BROADCAST_SECRET) => rt.post("/v1/realtime/internal/broadcast", body, { authorization: `Bearer ${secret}` });
  const clubEvent = (club: string, extra: Record<string, unknown> = {}) => ({ table: "club_cycles", eventType: "UPDATE", new: { club_id: club, ...extra }, old: {} });

  describe("POST /v1/realtime/ticket", () => {
    it("needs a member access token", async () => {
      const response = await rt.post("/v1/realtime/ticket", { scope: "user" });
      assert.equal(response.status, 401);
    });

    it("binds a user ticket to the caller, whatever user the body names", async () => {
      const caller = randomUUID();
      const { response, json } = await rt.ticket(caller, { scope: "user", userId: randomUUID(), target: randomUUID() });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(claimsOf(json.ticket).target, caller);
      assert.equal(claimsOf(json.ticket).sub, caller);
      assert.match(json.url, new RegExp(`^wss://api\\.test/v1/realtime/ws/user/${caller}\\?ticket=`));
      assert.ok(Date.parse(json.expiresAt) - Date.now() <= 60_000);
    });

    it("mints a club ticket only for an active member, checked through PostgREST with the caller's token", async () => {
      const caller = randomUUID();
      const club = randomUUID();
      serve(rt, {}, (call) => callerOf(call) === caller && call.query.get("status") === "eq.active");
      const before = rt.calls.length;
      assert.equal((await rt.ticket(caller, { scope: "club", clubId: club })).response.status, 200);
      const check = rt.calls[before];
      assert.equal(check.path, "club_memberships");
      assert.equal(check.query.get("club_id"), `eq.${club}`);
      assert.equal(callerOf(check), caller);
      assert.equal(check.apikey, "anon-key");
      assert.equal((await rt.ticket(randomUUID(), { scope: "club", clubId: club })).response.status, 403);
    });

    it("rejects malformed scopes, clubs and editions", async () => {
      const caller = randomUUID();
      for (const body of [{}, { scope: "admin" }, { scope: "club" }, { scope: "club", clubId: "not-a-uuid" }, { scope: "goty", editionYear: 1999 }, { scope: "goty", editionYear: "2026" }, { scope: "goty", editionYear: 2026.5 }]) {
        assert.equal((await rt.ticket(caller, body)).response.status, 400, JSON.stringify(body));
      }
      assert.equal((await rt.ticket(caller, { scope: "goty", editionYear: 2026 })).response.status, 200);
    });
  });

  describe("GET /v1/realtime/ws/:scope/:target", () => {
    it("checks Origin: the web origin and native clients connect, a foreign origin does not", async () => {
      const user = randomUUID();
      for (const [headers, status] of [
        [{ origin: "https://evil.test" }, 403],
        [{ origin: "http://api.test" }, 403],
        [{ origin: "https://api.test.evil.test" }, 403],
        [{ origin: WEB_ORIGIN }, 101],
        [{ origin: "https://api.test" }, 101],
        [{}, 101],
      ] as const) {
        const { json } = await rt.ticket(user, { scope: "user" });
        const response = await rt.upgrade(json.url, headers);
        assert.equal(response.status, status, JSON.stringify(headers));
        response.webSocket?.accept();
        response.webSocket?.close(1000, "done");
      }
    });

    it("refuses missing, expired, replayed and misrouted tickets and plain requests", async () => {
      const user = randomUUID();
      const club = randomUUID();
      const base = `https://api.test/v1/realtime/ws/club/${club}`;
      assert.equal((await rt.mf.dispatchFetch(base)).status, 426);
      assert.equal((await rt.upgrade(base)).status, 401);
      assert.equal((await rt.upgrade(base, { origin: "https://api.test" })).status, 401);
      const expired = await mintTicket(TOKEN_ENV, { ...SESSION, userId: user, scope: "club", target: club }, Date.now() - 61_000);
      assert.equal((await rt.upgrade(`${base}?ticket=${expired.ticket}`)).status, 401);
      const { json } = await rt.ticket(user, { scope: "club", clubId: club });
      const elsewhere = new URL(json.url);
      elsewhere.pathname = `/v1/realtime/ws/club/${randomUUID()}`;
      assert.equal((await rt.upgrade(elsewhere.toString())).status, 401);
      const asUser = new URL(json.url);
      asUser.pathname = `/v1/realtime/ws/user/${user}`;
      assert.equal((await rt.upgrade(asUser.toString())).status, 401);
      const first = await rt.upgrade(json.url);
      assert.equal(first.status, 101);
      first.webSocket?.accept();
      assert.equal((await rt.upgrade(json.url)).status, 401);
      assert.equal((await rt.upgrade(`https://api.test/v1/realtime/ws/club/not-a-uuid?ticket=${json.ticket}`)).status, 400);
      assert.equal((await rt.upgrade(`https://api.test/v1/realtime/ws/goty/2019?ticket=${json.ticket}`)).status, 400);
      first.webSocket?.close(1000, "done");
    });

    it("answers ping with pong through the hibernation auto-response", async () => {
      const socket = await rt.connect(randomUUID(), { scope: "user" });
      socket.send("ping");
      socket.send("ping");
      await socket.settle(100);
      assert.equal(socket.messages.filter((message) => message === "pong").length, 3);
      assert.equal(socket.changes().length, 0);
      socket.close();
    });

    it("ignores small client messages and closes a socket that sends an oversized one", async () => {
      const socket = await rt.connect(randomUUID(), { scope: "user" });
      socket.send("hello");
      socket.send("ping");
      await socket.waitFor("pong");
      socket.send("x".repeat(1024));
      assert.equal((await socket.waitClosed()).code, 1009);
    });
  });

  describe("broadcast isolation", () => {
    it("keeps each club and each user to its own events", async () => {
      const [clubA, clubB, userA, userB] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      const inA = await rt.connect(userA, { scope: "club", clubId: clubA });
      const alsoA = await rt.connect(userB, { scope: "club", clubId: clubA });
      const inB = await rt.connect(userB, { scope: "club", clubId: clubB });
      const mineA = await rt.connect(userA, { scope: "user" });
      const mineB = await rt.connect(userB, { scope: "user" });

      const sent = await internal({ scope: "club", target: clubA, event: clubEvent(clubA, { month: "2026-12" }) });
      assert.deepEqual(await sent.json(), { delivered: 2, disconnected: 0 });
      assert.equal((await inA.nextChange()).new.month, "2026-12");
      assert.equal((await alsoA.nextChange()).new.club_id, clubA);
      await internal({ scope: "user", target: userA, event: { table: "user_notifications", eventType: "INSERT", new: { user_id: userA, id: "n1" }, old: {} } });
      assert.equal((await mineA.nextChange()).new.id, "n1");
      assert.deepEqual(await quiet(inB, mineB), [0, 0]);
      for (const socket of [inA, alsoA, inB, mineA, mineB]) socket.close();
    });

    it("disconnects a removed member at once and leaves the rest subscribed", async () => {
      const [club, removed, stays] = [randomUUID(), randomUUID(), randomUUID()];
      const gone = await rt.connect(removed, { scope: "club", clubId: club });
      const goneTwice = await rt.connect(removed, { scope: "club", clubId: club });
      const kept = await rt.connect(stays, { scope: "club", clubId: club });
      const response = await internal({ scope: "club", target: club, disconnectUserId: removed, event: clubEvent(club, { id: "e1" }) });
      assert.deepEqual(await response.json(), { delivered: 1, disconnected: 2 });
      assert.equal((await gone.waitClosed()).code, 4003);
      assert.equal((await goneTwice.waitClosed()).code, 4003);
      await internal({ scope: "club", target: club, event: clubEvent(club, { id: "e2" }) });
      assert.equal((await kept.nextChange(2)).new.id, "e2");
      assert.equal(gone.changes().length, 0);
      kept.close();
    });
  });

  describe("POST /v1/realtime/internal/broadcast", () => {
    it("answers 401 to a wrong secret and 400 to an event outside its scope or target", async () => {
      const club = randomUUID();
      assert.equal((await internal({ scope: "club", target: club, event: clubEvent(club) }, "wrong")).status, 401);
      assert.equal((await rt.post("/v1/realtime/internal/broadcast", { scope: "club", target: club, event: clubEvent(club) })).status, 401);
      const user = randomUUID();
      for (const body of [
        { scope: "user", target: user, event: { ...clubEvent(club), new: { club_id: club, user_id: user } } },
        { scope: "club", target: club, event: clubEvent(randomUUID()) },
        { scope: "club", target: club, event: { ...clubEvent(club), table: "profiles" } },
        { scope: "club", target: club, event: { ...clubEvent(club), eventType: "TRUNCATE" } },
        { scope: "club", target: "../user", event: clubEvent(club) },
        { scope: "user", target: user, disconnectUserId: user },
        { scope: "club", target: club },
      ]) {
        assert.equal((await internal(body)).status, 400, JSON.stringify(body));
      }
    });

    it("answers 503 while REALTIME_BROADCAST_SECRET is unset", async () => {
      const unset = await startRealtime({ bindings: { REALTIME_BROADCAST_SECRET: "" } });
      try {
        const club = randomUUID();
        const response = await unset.post("/v1/realtime/internal/broadcast", { scope: "club", target: club, event: clubEvent(club) }, { authorization: "Bearer anything" });
        assert.equal(response.status, 503);
        const ticket = await unset.ticket(randomUUID(), { scope: "user" });
        assert.equal(ticket.response.status, 200);
      } finally {
        await unset.dispose();
      }
    });
  });

  describe("POST /v1/realtime/writes/*", () => {
    const write = async (userId: string, path: string, body: unknown) => rt.post(`/v1/realtime/writes/${path}`, body, await rt.bearer(userId));

    type Scene = { club: string; actor: string; other: string; clubSocket: TestSocket; actorSocket: TestSocket; otherSocket: TestSocket; otherClubSocket: TestSocket; gotySocket: TestSocket };
    type Case = {
      path: string;
      body: (scene: Scene, ids: Record<string, string>) => unknown;
      routes: (scene: Scene, ids: Record<string, string>) => Record<string, PostgrestReply | ((call: PostgrestCall) => PostgrestReply | undefined)>;
      mutation: string;
      expect: Array<{ socket: keyof Scene; table: string; eventType: string; check?: (event: ChangeFrame, scene: Scene, ids: Record<string, string>) => void }>;
    };

    async function scene(): Promise<Scene> {
      const club = randomUUID();
      const actor = randomUUID();
      const other = randomUUID();
      return {
        club,
        actor,
        other,
        clubSocket: await rt.connect(actor, { scope: "club", clubId: club }),
        actorSocket: await rt.connect(actor, { scope: "user" }),
        otherSocket: await rt.connect(other, { scope: "user" }),
        otherClubSocket: await rt.connect(other, { scope: "club", clubId: club }),
        gotySocket: await rt.connect(actor, { scope: "goty", editionYear: 2026 }),
      };
    }

    const sockets = (s: Scene) => [s.clubSocket, s.actorSocket, s.otherSocket, s.otherClubSocket, s.gotySocket];

    const CASES: Case[] = [
      {
        path: "cycle-comments",
        mutation: "POST rpc/post_thread_message",
        body: (_s, ids) => ({ action: "create", args: { thread_id: ids.cycle, message_body: "oi @ana", mentions: [ids.mentioned] } }),
        routes: (s, ids) => ({
          "POST rpc/post_thread_message": (call) => ((call.body as { thread_kind: string }).thread_kind === "cycle" ? { body: threadItem({ id: ids.message, club_id: s.club, thread_id: ids.cycle, user_id: s.actor }) } : { status: 400 }),
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "club_comments",
            eventType: "INSERT",
            check: (event, s, ids) => assert.deepEqual(event.new, { id: ids.message, club_id: s.club, cycle_id: ids.cycle }),
          },
          { socket: "otherClubSocket", table: "club_comments", eventType: "INSERT", check: (event) => assert.equal(event.new.body, undefined) },
        ],
      },
      {
        path: "comment-reactions",
        mutation: "POST rpc/set_thread_reaction_outcome",
        body: (_s, ids) => ({ action: "add", args: { message_id: ids.message, reaction: "🔥" } }),
        routes: (s, ids) => ({
          "POST rpc/set_thread_reaction_outcome": { body: { enabled: true, changed: true, id: ids.reaction, club_id: s.club, thread_id: ids.cycle } },
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "comment_reactions",
            eventType: "INSERT",
            check: (event, s, ids) => assert.deepEqual(event.new, { id: ids.reaction, comment_id: ids.message, club_id: s.club, cycle_id: ids.cycle }),
          },
        ],
      },
      {
        path: "club-messages",
        mutation: "POST rpc/post_thread_message",
        body: (_s, ids) => ({ action: "create", args: { thread_id: ids.meeting, message_body: "vamos?", mentions: [] } }),
        routes: (s, ids) => ({
          "POST rpc/post_thread_message": (call) => ((call.body as { thread_kind: string }).thread_kind === "meeting" ? { body: threadItem({ id: ids.message, club_id: s.club, thread_id: ids.meeting, thread_kind: "meeting", user_id: s.actor }) } : { status: 400 }),
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "club_messages",
            eventType: "INSERT",
            check: (event, s, ids) => assert.deepEqual(event.new, { id: ids.message, club_id: s.club, thread_id: ids.meeting }),
          },
        ],
      },
      {
        path: "club-message-reactions",
        mutation: "POST rpc/set_thread_reaction_outcome",
        body: (_s, ids) => ({ action: "remove", args: { message_id: ids.message, reaction: "👍" } }),
        routes: (s, ids) => ({
          "POST rpc/set_thread_reaction_outcome": (call) =>
            (call.body as { enabled: boolean }).enabled === false
              ? { body: { enabled: false, changed: true, id: ids.reaction, club_id: s.club, thread_id: ids.meeting } }
              : { status: 400 },
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "club_message_reactions",
            eventType: "DELETE",
            check: (event, s, ids) => assert.deepEqual(event.old, { id: ids.reaction, message_id: ids.message, club_id: s.club }),
          },
        ],
      },
      {
        path: "club-cycles",
        mutation: "POST rpc/set_scoped_club_game",
        body: (s) => ({ action: "set-game", args: { target_club: s.club, selected_game_id: "game-1", mode: "replace" } }),
        routes: (s, ids) => ({
          "POST rpc/set_scoped_club_game": { body: { undo_event_id: ids.event } },
          "GET club_cycles": { body: [{ id: ids.cycle, club_id: s.club, game_id: "game-1", status: "active", month: "2026-12" }] },
        }),
        expect: [{ socket: "clubSocket", table: "club_cycles", eventType: "UPDATE", check: (event, s, ids) => assert.deepEqual(event.new, { id: ids.cycle, club_id: s.club, month: "2026-12" }) }],
      },
      {
        path: "club-settings",
        mutation: "PATCH club_settings",
        body: (s) => ({ action: "update", args: { club_id: s.club, changes: { secret_voting: true } } }),
        routes: (s) => ({ "PATCH club_settings": { body: [{ club_id: s.club, secret_voting: true }] } }),
        expect: [{ socket: "clubSocket", table: "club_settings", eventType: "UPDATE", check: (event, s) => assert.deepEqual(event.new, { club_id: s.club }) }],
      },
      {
        path: "club-meetings",
        mutation: "POST rpc/set_meeting_rsvp",
        body: (_s, ids) => ({ action: "rsvp", args: { target_meeting: ids.meeting, rsvp_status: "going", rsvp_reason: null } }),
        routes: (s, ids) => ({
          "POST rpc/set_meeting_rsvp": { body: { status: "going" } },
          "GET club_meetings": { body: [{ id: ids.meeting, club_id: s.club, status: "scheduled" }] },
        }),
        expect: [{ socket: "clubSocket", table: "club_meetings", eventType: "UPDATE", check: (event, _s, ids) => assert.equal(event.new.id, ids.meeting) }],
      },
      {
        path: "club-memberships",
        mutation: "POST rpc/manage_club_member",
        body: (s) => ({ action: "manage", args: { target_club: s.club, target_user: s.other, action: "removed" } }),
        routes: () => ({ "POST rpc/manage_club_member": { status: 204 } }),
        expect: [{ socket: "otherSocket", table: "club_memberships", eventType: "UPDATE", check: (event, s) => assert.deepEqual(event.new, { club_id: s.club, user_id: s.other }) }],
      },
      {
        path: "notifications",
        mutation: "PATCH user_notifications",
        body: (_s, ids) => ({ action: "unread", args: { ids: [ids.notification] } }),
        routes: (s, ids) => ({
          "PATCH user_notifications": (call) =>
            call.query.get("user_id") === `eq.${s.actor}` && call.query.get("id") === `in.(${ids.notification})` ? { body: [{ id: ids.notification, user_id: s.actor, read_at: null }] } : { status: 400 },
        }),
        expect: [{ socket: "actorSocket", table: "user_notifications", eventType: "UPDATE", check: (event, _s, ids) => assert.equal(event.new.id, ids.notification) }],
      },
      {
        path: "reward-grants",
        mutation: "POST rpc/acknowledge_reward_grant",
        body: (_s, ids) => ({ action: "acknowledge", args: { target_grant_id: ids.grant } }),
        routes: (s, ids) => ({
          "POST rpc/acknowledge_reward_grant": { status: 204 },
          "GET user_reward_grants": { body: [{ id: ids.grant, user_id: s.actor, reward_id: "ori", seen_at: "2026-12-13T12:00:00Z" }] },
        }),
        expect: [
          {
            socket: "actorSocket",
            table: "user_reward_grants",
            eventType: "UPDATE",
            check: (event, s, ids) => assert.deepEqual(event.new, { id: ids.grant, user_id: s.actor, seen_at: "2026-12-13T12:00:00Z" }),
          },
        ],
      },
      {
        path: "goty-events",
        mutation: "POST rpc/set_goty_event_settings",
        body: () => ({ action: "settings", args: { target_edition_year: 2026, next_status: "voting" } }),
        routes: () => ({ "POST rpc/set_goty_event_settings": { body: { edition_year: 2026, status: "voting" } } }),
        expect: [{ socket: "gotySocket", table: "goty_events", eventType: "UPDATE", check: (event) => assert.deepEqual(event.new, { edition_year: 2026 }) }],
      },
      {
        path: "goty-categories",
        mutation: "POST rpc/set_goty_category_winner",
        body: () => ({ action: "winner", args: { target_category_id: GOTY_CATEGORY, target_winner_nominee_id: GOTY_NOMINEE } }),
        routes: () => ({
          "POST rpc/set_goty_category_winner": (call) =>
            (call.body as { target_category_id: string }).target_category_id === GOTY_CATEGORY ? { status: 204 } : { status: 400 },
          "GET goty_categories": (call) =>
            call.query.get("id") === `eq.${GOTY_CATEGORY}` ? { body: [{ id: GOTY_CATEGORY, edition_year: 2026, winner_nominee_id: GOTY_NOMINEE }] } : { body: [] },
        }),
        expect: [{ socket: "gotySocket", table: "goty_categories", eventType: "UPDATE", check: (event) => assert.deepEqual(event.new, { id: GOTY_CATEGORY, edition_year: 2026 }) }],
      },
    ];

    const ids = () => Object.fromEntries(["cycle", "message", "meeting", "mentioned", "event", "notification", "grant", "reaction"].map((key) => [key, randomUUID()]));

    it("covers the twelve realtime tables", () => {
      assert.equal(CASES.length, 12);
      assert.deepEqual(new Set(CASES.flatMap((entry) => entry.expect.map((expected) => expected.table))).size, 12);
    });

    for (const entry of CASES) {
      it(`${entry.path}: broadcasts the row PostgREST returned, after the write succeeds`, async () => {
        const s = await scene();
        const keys = ids();
        serve(rt, entry.routes(s, keys));
        const before = rt.calls.length;
        const response = await write(s.actor, entry.path, entry.body(s, keys));
        assert.ok(response.status >= 200 && response.status < 300, `${response.status} ${await response.clone().text()}`);
        const mutation = rt.calls.slice(before).find((call) => `${call.method} ${call.path}` === entry.mutation);
        assert.ok(mutation, entry.mutation);
        assert.equal(callerOf(mutation), s.actor);
        assert.equal(mutation.apikey, "anon-key");
        for (const expected of entry.expect) {
          const event = await s[expected.socket as "clubSocket"].nextChange();
          assert.equal(event.table, expected.table);
          assert.equal(event.eventType, expected.eventType);
          expected.check?.(event, s, keys);
        }
        for (const socket of sockets(s)) socket.close();
      });

      it(`${entry.path}: broadcasts nothing when PostgREST refuses the write`, async () => {
        const s = await scene();
        const keys = ids();
        const routes = entry.routes(s, keys);
        for (const status of [403, 409, 500]) {
          serve(rt, { ...routes, [entry.mutation]: { status, body: { code: "42501", message: "denied" } } });
          const response = await write(s.actor, entry.path, entry.body(s, keys));
          assert.equal(response.status, status);
        }
        assert.deepEqual(await quiet(...sockets(s)), [0, 0, 0, 0, 0]);
        for (const socket of sockets(s)) socket.close();
      });
    }

    it("disconnects the removed member's club socket and keeps the actor's", async () => {
      const s = await scene();
      serve(rt, { "POST rpc/manage_club_member": { status: 204 } });
      const response = await write(s.actor, "club-memberships", { action: "manage", args: { target_club: s.club, target_user: s.other, action: "banned" } });
      assert.equal(response.status, 204);
      assert.equal((await s.otherClubSocket.waitClosed()).code, 4003);
      assert.deepEqual((await s.otherSocket.nextChange()).new, { club_id: s.club, user_id: s.other });
      assert.equal(s.clubSocket.closed(), null);
      for (const socket of sockets(s)) socket.close();
    });

    it("broadcasts nothing when the write returns no row", async () => {
      const s = await scene();
      serve(rt, { "PATCH club_settings": { body: [] } });
      const response = await write(s.actor, "club-settings", { action: "update", args: { club_id: s.club, changes: { secret_voting: false } } });
      assert.equal(response.status, 200);
      assert.deepEqual(await quiet(...sockets(s)), [0, 0, 0, 0, 0]);
      for (const socket of sockets(s)) socket.close();
    });

    it("routes a broadcast by the row PostgREST returned, never by the ids the client sent", async () => {
      const s = await scene();
      const elsewhere = randomUUID();
      const watcher = await rt.connect(randomUUID(), { scope: "club", clubId: elsewhere });
      serve(rt, { "PATCH club_settings": { body: [{ club_id: elsewhere, secret_voting: true }] } });
      await write(s.actor, "club-settings", { action: "update", args: { club_id: s.club, changes: { secret_voting: true } } });
      assert.equal((await watcher.nextChange()).new.club_id, elsewhere);
      assert.deepEqual(await quiet(...sockets(s)), [0, 0, 0, 0, 0]);
      watcher.close();
      for (const socket of sockets(s)) socket.close();
    });

    it("refuses malformed ids, filter injection, unknown actions, arguments and columns before calling PostgREST", async () => {
      const actor = randomUUID();
      const club = randomUUID();
      const before = rt.calls.length;
      const bad: Array<[string, unknown]> = [
        ["club-meetings", { action: "rsvp", args: { target_meeting: "x&select=*", rsvp_status: "going" } }],
        ["club-meetings", { action: "rsvp", args: { target_meeting: `${club},id.neq.0` } }],
        ["club-settings", { action: "update", args: { club_id: `${club}&or=(club_id.neq.0)`, changes: { secret_voting: true } } }],
        ["club-settings", { action: "update", args: { club_id: club, changes: { owner_id: actor } } }],
        ["club-settings", { action: "update", args: { club_id: club, changes: {} } }],
        ["notifications", { action: "unread", args: { ids: ["1)", club] } }],
        ["notifications", { action: "unread", args: { ids: [] } }],
        ["cycle-comments", { action: "create", args: { thread_id: club, message_body: "x", user_id: randomUUID() } }],
        ["cycle-comments", { action: "drop", args: {} }],
        ["comment-reactions", { action: "add", args: { message_id: club, reaction: "x".repeat(40) } }],
        ["club-memberships", { action: "manage", args: { target_club: club, target_user: actor, action: "owner" } }],
        ["goty-events", { action: "settings", args: { target_edition_year: "2026" } }],
        ["goty-categories", { action: "winner", args: { target_category_id: "../goty_events" } }],
        ["unknown-table", { action: "create", args: {} }],
      ];
      for (const [path, body] of bad) {
        const response = await write(actor, path, body);
        assert.equal(response.status, path === "unknown-table" ? 404 : 400, `${path} ${JSON.stringify(body)}`);
      }
      assert.equal(rt.calls.length, before);
    });

    it("needs a member token", async () => {
      const response = await rt.post("/v1/realtime/writes/club-settings", { action: "update", args: {} });
      assert.equal(response.status, 401);
    });

    it("answers 503 while POSTGREST_URL is unset", async () => {
      const unset = await startRealtime({ bindings: { POSTGREST_URL: "" } });
      try {
        const user = randomUUID();
        const response = await unset.post(
          "/v1/realtime/writes/club-settings",
          { action: "update", args: { club_id: randomUUID(), changes: { secret_voting: true } } },
          await unset.bearer(user),
        );
        assert.equal(response.status, 503);
        assert.equal((await unset.ticket(user, { scope: "club", clubId: randomUUID() })).response.status, 503);
        assert.equal(unset.calls.length, 0);
      } finally {
        await unset.dispose();
      }
    });
  });
});

describe("POST /v1/auth/logout", () => {
  type Call = [string, string, ...unknown[]];

  function hubs(h: ReturnType<typeof createHarness>, clubs: string[], gotyYears: string[] = []) {
    const calls: Call[] = [];
    const namespace = (kind: string, extra: Record<string, unknown> = {}) => ({
      idFromName: (name: string) => name,
      get: (id: string) =>
        new Proxy(extra, {
          get: (target, method: string) =>
            method in target ? target[method] : async (...args: unknown[]) => void calls.push([kind, id, method, ...args]),
        }),
    });
    const tracked = [
      ...clubs.map((target) => ({ scope: "club", target })),
      ...gotyYears.map((target) => ({ scope: "goty", target })),
    ];
    (h.env as { USER_DO?: unknown }).USER_DO = namespace("user", { trackedTargets: async () => tracked });
    (h.env as { CLUB_DO?: unknown }).CLUB_DO = namespace("club");
    (h.env as { GOTY_DO?: unknown }).GOTY_DO = namespace("goty");
    return calls;
  }

  for (const scope of ["current", "others", "all"] as const) {
    it(`closes the ${scope} realtime sockets on the user and every tracked club or goty hub, and refuses their pending tickets`, async () => {
      const h = createHarness();
      const clubs = [randomUUID(), randomUUID()];
      const gotyYears = ["2026"];
      const calls = hubs(h, clubs, gotyYears);
      const mine = await h.signInWeb({ sub: "google-logout", email: "logout@gmail.com" });
      await h.signInWeb({ sub: "google-logout", email: "logout@gmail.com" });
      assert.equal((await h.post("/v1/auth/logout", { scope, refresh_token: mine.refreshToken })).status, 204);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const userId = String(h.sqlite.prepare("SELECT user_id FROM auth_identities WHERE google_sub = 'google-logout'").get()?.user_id);
      const revoked = h.sqlite.prepare("SELECT id FROM auth_sessions WHERE revoked_at IS NOT NULL").all().map((row) => String(row.id));
      const kept = h.sqlite.prepare("SELECT id FROM auth_sessions WHERE revoked_at IS NULL").all().map((row) => String(row.id));
      const sid = scope === "others" ? kept[0] : revoked[0];
      const expected: Record<typeof scope, (target: string) => unknown[]> = {
        all: (kind) => (kind === "user" ? ["disconnectAll", 4001, "logged_out"] : ["disconnectUser", userId, 4001, "logged_out"]),
        current: () => ["disconnectSession", sid, 4001, "logged_out"],
        others: () => ["disconnectOtherSessions", userId, sid, 4001, "logged_out"],
      };
      assert.deepEqual(
        calls.sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`)),
        [
          ...clubs.sort().map((club) => ["club", club, ...expected[scope]("club")]),
          ...gotyYears.map((edition) => ["goty", edition, ...expected[scope]("goty")]),
          ["user", userId, ...expected[scope]("user")],
        ],
      );
    });
  }
});

describe("realtime revocation and session expiry on Miniflare", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime();
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(() => serve(rt, {}));

  const internal = (body: unknown) => rt.post("/v1/realtime/internal/broadcast", body, { authorization: `Bearer ${BROADCAST_SECRET}` });
  const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
  const logout = (scope: string, refreshToken: string) => rt.post("/v1/auth/logout", { scope, refresh_token: refreshToken });

  it("answers a ticket with the caller's session and an authorization expiry bound to the access token", async () => {
    const user = randomUUID();
    const { json } = await rt.ticket(user, { scope: "user" });
    const claims = claimsOf(json.ticket);
    assert.equal(claims.sid, `session-${user}`);
    assert.equal(Date.parse(json.authExpiresAt), claims.authExp);
    const left = Date.parse(json.authExpiresAt) - Date.now();
    assert.ok(left > 13 * 60_000 && left <= 15 * 60_000, String(left));
  });

  it("refuses a pending club ticket minted before the member was removed, and admits one minted after", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const pending = await rt.ticket(user, { scope: "club", clubId: club });
    await tick();
    await internal({ scope: "club", target: club, disconnectUserId: user });
    assert.equal((await rt.upgrade(pending.json.url)).status, 403);
    await tick();
    const later = await rt.connect(user, { scope: "club", clubId: club });
    assert.equal(later.closed(), null);
    later.close();
  });

  it("logout all closes the user and club sockets of every session and refuses their pending tickets", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const a = await rt.session(user);
    const b = await rt.session(user);
    const sockets = [await rt.connect(user, { scope: "user" }, {}, a.headers), await rt.connect(user, { scope: "club", clubId: club }, {}, b.headers)];
    const pending = [await rt.ticket(user, { scope: "user" }, a.headers), await rt.ticket(user, { scope: "club", clubId: club }, b.headers)];
    await tick();
    assert.equal((await logout("all", a.refreshToken)).status, 204);
    for (const socket of sockets) assert.deepEqual(await socket.waitClosed(), { code: 4001, reason: "logged_out" });
    for (const ticket of pending) assert.equal((await rt.upgrade(ticket.json.url)).status, 403);
  });

  it("logout current closes and refuses only that session, on the user and on the club", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const a = await rt.session(user);
    const b = await rt.session(user);
    const aSockets = [await rt.connect(user, { scope: "user" }, {}, a.headers), await rt.connect(user, { scope: "club", clubId: club }, {}, a.headers)];
    const bSockets = [await rt.connect(user, { scope: "user" }, {}, b.headers), await rt.connect(user, { scope: "club", clubId: club }, {}, b.headers)];
    const aPending = await rt.ticket(user, { scope: "club", clubId: club }, a.headers);
    const bPending = await rt.ticket(user, { scope: "club", clubId: club }, b.headers);
    await tick();
    assert.equal((await logout("current", a.refreshToken)).status, 204);
    for (const socket of aSockets) assert.equal((await socket.waitClosed()).code, 4001);
    assert.equal((await rt.upgrade(aPending.json.url)).status, 403);
    const admitted = await rt.upgrade(bPending.json.url);
    assert.equal(admitted.status, 101);
    admitted.webSocket?.accept();
    admitted.webSocket?.close(1000, "done");
    await internal({ scope: "club", target: club, event: { table: "club_cycles", eventType: "UPDATE", new: { club_id: club, id: "after" }, old: {} } });
    assert.equal((await bSockets[1].nextChange()).new.id, "after");
    assert.equal(bSockets[0].closed(), null);
    for (const socket of bSockets) socket.close();
  });

  it("logout others keeps only the calling session and leaves other members alone", async () => {
    const [club, user, neighbour] = [randomUUID(), randomUUID(), randomUUID()];
    const a = await rt.session(user);
    const b = await rt.session(user);
    const aClub = await rt.connect(user, { scope: "club", clubId: club }, {}, a.headers);
    const bClub = await rt.connect(user, { scope: "club", clubId: club }, {}, b.headers);
    const bUser = await rt.connect(user, { scope: "user" }, {}, b.headers);
    const other = await rt.connect(neighbour, { scope: "club", clubId: club });
    const aPending = await rt.ticket(user, { scope: "club", clubId: club }, a.headers);
    const bPending = await rt.ticket(user, { scope: "user" }, b.headers);
    await tick();
    assert.equal((await logout("others", a.refreshToken)).status, 204);
    assert.equal((await bClub.waitClosed()).code, 4001);
    assert.equal((await bUser.waitClosed()).code, 4001);
    assert.equal((await rt.upgrade(bPending.json.url)).status, 403);
    const admitted = await rt.upgrade(aPending.json.url);
    assert.equal(admitted.status, 101);
    admitted.webSocket?.accept();
    admitted.webSocket?.close(1000, "done");
    assert.equal(aClub.closed(), null);
    assert.equal(other.closed(), null);
    aClub.close();
    other.close();
  });

  it("refuses a ticket whose authorization lapsed and closes a socket at its expiry without delivering", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const active = await rt.session(user);
    const url = (ticket: string) => `https://api.test/v1/realtime/ws/club/${club}?ticket=${ticket}`;
    const lapsed = await mintTicket(TOKEN_ENV, { userId: user, sessionId: active.sessionId, authExpiresAt: Date.now() - 1, scope: "club", target: club }, Date.now());
    assert.equal((await rt.upgrade(url(lapsed.ticket))).status, 403);
    const short = await mintTicket(TOKEN_ENV, { userId: user, sessionId: active.sessionId, authExpiresAt: Date.now() + 1_000, scope: "club", target: club }, Date.now());
    const expiring = await rt.open(url(short.ticket));
    const fresh = await rt.connect(randomUUID(), { scope: "club", clubId: club });
    await tick(1_100);
    await internal({ scope: "club", target: club, event: { table: "club_cycles", eventType: "UPDATE", new: { club_id: club, id: "late" }, old: {} } });
    assert.deepEqual(await expiring.waitClosed(), { code: 4001, reason: "session_expired" });
    assert.equal(expiring.changes().length, 0);
    assert.equal((await fresh.nextChange()).new.id, "late");
    fresh.close();
  });

  for (const scope of ["all", "current", "others"] as const) {
    it(`closes open goty sockets, refuses pending goty tickets, and aborts an in-flight club ticket during concurrent ${scope} logout`, async () => {
      const [club, user] = [randomUUID(), randomUUID()];
      const caller = await rt.session(user);
      const target = scope === "others" ? await rt.session(user) : caller;
      const gotyOpen = await rt.connect(user, { scope: "goty", editionYear: 2026 }, {}, target.headers);
      const gotyPending = await rt.ticket(user, { scope: "goty", editionYear: 2026 }, target.headers);
      const keptPending = scope === "others" ? await rt.ticket(user, { scope: "goty", editionYear: 2026 }, caller.headers) : null;

      let membershipStarted = () => undefined;
      let releaseMembership = () => undefined;
      const entered = new Promise<void>((resolve) => {
        membershipStarted = () => resolve();
      });
      const gate = new Promise<void>((resolve) => {
        releaseMembership = () => resolve();
      });
      rt.handlers.splice(0, rt.handlers.length, async (call) => {
        if (call.method === "GET" && call.path === "club_memberships") {
          membershipStarted();
          await gate;
          return { body: ownMembership(call) };
        }
        return undefined;
      });

      const inFlight = rt.ticket(user, { scope: "club", clubId: club }, target.headers);
      await entered;
      assert.equal((await logout(scope, caller.refreshToken)).status, 204);
      releaseMembership();

      assert.equal((await inFlight).response.status, 401);
      assert.deepEqual(await gotyOpen.waitClosed(), { code: 4001, reason: "logged_out" });
      assert.equal((await rt.upgrade(gotyPending.json.url)).status, 403);
      if (keptPending) {
        const admitted = await rt.upgrade(keptPending.json.url);
        assert.equal(admitted.status, 101);
        admitted.webSocket?.accept();
        admitted.webSocket?.close(1000, "done");
      }
    });
  }

  it("refuses a club ticket whose membership lookup started before the member was removed", async () => {
    const [club, member, admin] = [randomUUID(), randomUUID(), randomUUID()];
    const active = await rt.session(member);
    let held = false;
    let membershipStarted = () => undefined;
    let releaseMembership = () => undefined;
    const entered = new Promise<void>((resolve) => {
      membershipStarted = () => resolve();
    });
    const gate = new Promise<void>((resolve) => {
      releaseMembership = () => resolve();
    });
    rt.handlers.splice(0, rt.handlers.length, async (call) => {
      if (call.method === "GET" && call.path === "club_memberships") {
        if (!held) {
          held = true;
          membershipStarted();
          await gate;
        }
        return { body: ownMembership(call) };
      }
      if (call.method === "POST" && call.path === "rpc/manage_club_member") return { status: 204 };
      return undefined;
    });

    const inFlight = rt.ticket(member, { scope: "club", clubId: club }, active.headers);
    await entered;
    const existing = await rt.connect(member, { scope: "club", clubId: club }, {}, active.headers);
    await tick(5);
    assert.equal(
      (await rt.post("/v1/realtime/writes/club-memberships", { action: "manage", args: { target_club: club, target_user: member, action: "removed" } }, await rt.bearer(admin))).status,
      204,
    );
    assert.equal((await existing.waitClosed()).code, 4003);
    releaseMembership();

    const minted = await inFlight;
    if (minted.response.status === 200) {
      assert.equal((await rt.upgrade(minted.json.url)).status, 403);
    } else {
      assert.ok([401, 403].includes(minted.response.status));
    }
  });

  it("measures text frames in UTF-8 bytes", async () => {
    const socket = await rt.connect(randomUUID(), { scope: "user" });
    socket.send("😀".repeat(100));
    assert.equal((await socket.waitClosed()).code, 1009);
  });

  it("strips content from every broadcast, even one the internal route was handed", async () => {
    const [club, author] = [randomUUID(), randomUUID()];
    const socket = await rt.connect(randomUUID(), { scope: "club", clubId: club });
    const content = { body: "spoiler", spoiler_hint: "final", mentioned_user_ids: [author], user_id: author };
    for (const [table, row] of [
      ["club_comments", { id: "c1", club_id: club, cycle_id: "cy1", ...content }],
      ["club_messages", { id: "m1", club_id: club, thread_id: "t1", ...content }],
    ] as const) {
      assert.equal((await internal({ scope: "club", target: club, event: { table, eventType: "INSERT", new: row, old: {} } })).status, 200);
    }
    const events = [await socket.nextChange(1), await socket.nextChange(2)];
    assert.deepEqual(events[0].new, { id: "c1", club_id: club, cycle_id: "cy1" });
    assert.deepEqual(events[1].new, { id: "m1", club_id: club, thread_id: "t1" });
    for (const raw of socket.messages) for (const key of Object.keys(content)) assert.equal(raw.includes(`"${key}"`), false, key);
    socket.close();
  });
});

describe("realtime writes: authoritative targets, database notifications and no-ops", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime();
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(() => {
    serve(rt, {});
  });

  const write = async (server: RealtimeServer, userId: string, path: string, body: unknown) =>
    server.post(`/v1/realtime/writes/${path}`, body, await server.bearer(userId));
  const called = (server: RealtimeServer, since: number, key: string) => server.calls.slice(since).filter((call) => `${call.method} ${call.path}` === key);

  it("undo routes by the club of the change event, broadcasts a delete when no cycle is left, and refuses a mismatched club", async () => {
    const [club, elsewhere, actor, event] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const mine = await rt.connect(actor, { scope: "club", clubId: club });
    const theirs = await rt.connect(actor, { scope: "club", clubId: elsewhere });
    serve(rt, {
      "GET club_cycle_changes": (call) => (call.query.get("id") === `eq.${event}` ? { body: [{ club_id: club }] } : { body: [] }),
      "POST rpc/scoped_cycle_undo": { body: { ok: true } },
      "GET club_cycles": { body: [] },
    });
    const start = rt.calls.length;
    assert.equal((await write(rt, actor, "club-cycles", { action: "undo", args: { change_event_id: event } })).status, 200);
    const deleted = await mine.nextChange();
    assert.equal(deleted.eventType, "DELETE");
    assert.deepEqual(deleted.old, { club_id: club });
    assert.deepEqual(await quiet(theirs), [0]);
    assert.equal(called(rt, start, "GET club_cycles")[0].query.get("club_id"), `eq.${club}`);

    const before = rt.calls.length;
    assert.equal((await write(rt, actor, "club-cycles", { action: "undo", args: { club_id: elsewhere, change_event_id: event } })).status, 400);
    assert.equal((await write(rt, actor, "club-cycles", { action: "redo", args: { change_event_id: randomUUID() } })).status, 403);
    assert.equal(called(rt, before, "POST rpc/scoped_cycle_undo").length + called(rt, before, "POST rpc/scoped_cycle_redo").length, 0);

    serve(rt, {
      "GET club_cycle_changes": { body: [{ club_id: club }] },
      "POST rpc/scoped_cycle_redo": { body: { ok: true } },
      "GET club_cycles": { body: [{ id: "cy", club_id: club, month: "2026-11", game_id: "g" }] },
    });
    assert.equal((await write(rt, actor, "club-cycles", { action: "redo", args: { club_id: club.toUpperCase(), change_event_id: event } })).status, 200);
    assert.deepEqual((await mine.nextChange(2)).new, { id: "cy", club_id: club, month: "2026-11" });
    mine.close();
    theirs.close();
  });

  it("option vote and removal broadcast to the meeting and club of the option, never the ones the client named", async () => {
    const [club, elsewhere, actor, meeting, option] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const mine = await rt.connect(actor, { scope: "club", clubId: club });
    const theirs = await rt.connect(actor, { scope: "club", clubId: elsewhere });
    serve(rt, {
      "GET club_meeting_options": (call) => (call.query.get("id") === `eq.${option}` ? { body: [{ meeting_id: meeting, club_id: club }] } : { body: [] }),
      "POST rpc/set_meeting_option_vote": { body: true },
      "POST rpc/remove_meeting_option": { status: 204 },
    });
    assert.equal((await write(rt, actor, "club-meetings", { action: "option-vote", args: { target_option: option, available: true } })).status, 200);
    assert.deepEqual((await mine.nextChange()).new, { id: meeting, club_id: club });
    assert.equal((await write(rt, actor, "club-meetings", { action: "remove-option", args: { target_meeting: meeting, target_option: option } })).status, 204);
    assert.deepEqual((await mine.nextChange(2)).new, { id: meeting, club_id: club });

    const before = rt.calls.length;
    assert.equal((await write(rt, actor, "club-meetings", { action: "remove-option", args: { target_meeting: randomUUID(), target_option: option } })).status, 400);
    assert.equal((await write(rt, actor, "club-meetings", { action: "option-vote", args: { target_option: randomUUID(), available: false } })).status, 403);
    assert.equal(called(rt, before, "POST rpc/remove_meeting_option").length + called(rt, before, "POST rpc/set_meeting_option_vote").length, 0);
    assert.deepEqual(await quiet(theirs), [0]);
    mine.close();
    theirs.close();
  });

  it("accepts real GOTY category keys and nominee ids up to 160 characters", async () => {
    const actor = randomUUID();
    serve(rt, { "POST rpc/set_goty_category_winner": { status: 204 }, "GET goty_categories": { body: [] } });
    const before = rt.calls.length;
    for (const [category, nominee] of [
      ["tga2026:game-of-the-year", GOTY_NOMINEE],
      ["tga2026:game-of-the-year", null],
      ["tga2026:game-of-the-year", `tga2026:${"x".repeat(152)}`],
    ]) {
      const response = await write(rt, actor, "goty-categories", { action: "winner", args: { target_category_id: category, target_winner_nominee_id: nominee } });
      assert.equal(response.status, 204, String(nominee));
    }
    assert.equal(GOTY_NOMINEE.length, 71);
    const sent = called(rt, before, "POST rpc/set_goty_category_winner").map((call) => call.body);
    assert.deepEqual(sent[0], { target_category_id: "tga2026:game-of-the-year", target_winner_nominee_id: GOTY_NOMINEE });
    for (const bad of [{ target_category_id: "" }, { target_category_id: "x".repeat(129) }, { target_category_id: "a,b" }, { target_category_id: "ok", target_winner_nominee_id: "x".repeat(161) }]) {
      assert.equal((await write(rt, actor, "goty-categories", { action: "winner", args: bad })).status, 400, JSON.stringify(bad));
    }
  });

  async function threadScene(server: RealtimeServer) {
    const [club, actor, mentioned, blocked, meeting, message] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    return {
      club,
      actor,
      mentioned,
      blocked,
      meeting,
      message,
      sockets: {
        actor: await server.connect(actor, { scope: "user" }),
        mentioned: await server.connect(mentioned, { scope: "user" }),
        blocked: await server.connect(blocked, { scope: "user" }),
      },
      routes: {
        "POST rpc/post_thread_message": { body: threadItem({ id: message, club_id: club, thread_id: meeting, thread_kind: "meeting", user_id: actor }) },
        "POST rpc/edit_thread_message": { status: 204 },
        "GET club_messages": { body: [{ id: message, club_id: club, thread_id: meeting, user_id: actor, body: "oi", mentioned_user_ids: [mentioned, blocked] }] },
      } as Record<string, PostgrestReply | ((call: PostgrestCall) => PostgrestReply | undefined)>,
    };
  }

  it("delivers exactly the notifications the database created for a new message, and none for an edit", async () => {
    const t = await threadScene(rt);
    const replyTo = randomUUID();
    const replied = await rt.connect(replyTo, { scope: "user" });
    const lookups: PostgrestCall[] = [];
    serve(rt, {
      ...t.routes,
      "GET user_notifications": (call) => {
        lookups.push(call);
        return call.query.get("dedupe_key") === `eq.message:${t.message}`
          ? { body: [{ id: "a0000000-0000-4000-8000-000000000001", user_id: t.mentioned }, { id: "a0000000-0000-4000-8000-000000000002", user_id: replyTo }] }
          : { body: [] };
      },
    });
    assert.equal((await write(rt, t.actor, "club-messages", { action: "edit", args: { message_id: t.message, message_body: "oi!", mentions: [t.mentioned] } })).status, 204);
    assert.deepEqual(await quiet(t.sockets.mentioned, replied), [0, 0]);
    assert.equal(lookups.length, 0);

    const create = { action: "create", args: { thread_id: t.meeting, message_body: "oi", mentions: [t.mentioned, t.blocked] } };
    assert.equal((await write(rt, t.actor, "club-messages", create)).status, 200);
    assert.deepEqual((await t.sockets.mentioned.nextChange()).new, { id: "a0000000-0000-4000-8000-000000000001", user_id: t.mentioned });
    assert.deepEqual((await replied.nextChange()).new, { id: "a0000000-0000-4000-8000-000000000002", user_id: replyTo });
    assert.deepEqual(await quiet(t.sockets.blocked, t.sockets.actor), [0, 0]);
    assert.equal(lookups.length, 1);
    await assertServiceToken(lookups[0].authorization, await rt.mf.dispatchFetch("https://api.test/.well-known/jwks.json"));
    assert.equal(lookups[0].apikey, "anon-key");
    assert.equal(lookups[0].query.get("select"), "id,user_id");
    for (const socket of [...Object.values(t.sockets), replied]) socket.close();
  });

  describe("reads after a message changes", () => {
    const THREADS = [
      { route: "cycle-comments", table: "club_comments", column: "cycle_id" },
      { route: "club-messages", table: "club_messages", column: "thread_id" },
    ];

    async function change(route: string, table: string, action: "edit" | "delete", replies: (row: Record<string, unknown>) => Parameters<typeof serve>[1]) {
      const [club, actor, thread, id] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      const socket = await rt.connect(actor, { scope: "club", clubId: club });
      const column = THREADS.find((item) => item.route === route)!.column;
      const row = { id, club_id: club, [column]: thread, user_id: actor, body: "triste" };
      serve(rt, replies(row));
      const start = rt.calls.length;
      const args = action === "edit" ? { message_id: id, message_body: "triste" } : { message_id: id };
      const response = await write(rt, actor, route, { action, args });
      assert.ok(response.ok);
      const event = await socket.nextChange();
      const reads = called(rt, start, `GET ${table}`).length;
      assert.equal(socket.messages.some((raw) => raw.includes("triste")), false);
      socket.close();
      return { event, reads, ids: { id, club_id: club, [column]: thread } };
    }

    for (const { route, table, column } of THREADS) {
      it(`announces an edit in ${table} from the answer of the write`, async () => {
        const { event, reads, ids } = await change(route, table, "edit", (row) => ({
          "POST rpc/edit_thread_message": { body: threadItem({ ...row, thread_id: row[column] }) },
          [`GET ${table}`]: { body: [row] },
        }));
        assert.deepEqual([event.table, event.eventType, event.new], [table, "UPDATE", ids]);
        assert.equal(reads, 0);
      });

      it(`reads ${table} when the edit answers without the thread`, async () => {
        const { event, reads, ids } = await change(route, table, "edit", (row) => ({
          "POST rpc/edit_thread_message": { body: { id: row.id, club_id: row.club_id } },
          [`GET ${table}`]: { body: [row] },
        }));
        assert.deepEqual([event.eventType, event.new], ["UPDATE", ids]);
        assert.equal(reads, 1);
      });
    }

    it("announces a deleted meeting message from the row read before the write", async () => {
      const { event, reads, ids } = await change("club-messages", "club_messages", "delete", (row) => ({
        "POST rpc/delete_thread_message": { status: 204 },
        "GET club_messages": { body: [row] },
      }));
      assert.deepEqual([event.eventType, event.new], ["UPDATE", ids]);
      assert.equal(reads, 1);
    });

    it("reads a deleted meeting message again when the first read found nothing", async () => {
      let answers = 0;
      const { event, reads, ids } = await change("club-messages", "club_messages", "delete", (row) => ({
        "POST rpc/delete_thread_message": { status: 204 },
        "GET club_messages": () => ({ body: answers++ ? [row] : [] }),
      }));
      assert.deepEqual([event.eventType, event.new], ["UPDATE", ids]);
      assert.equal(reads, 2);
    });
  });

  describe("message content in the event", () => {
    type Block = [from: string, to: string];
    type Club = { members?: string[]; blocks?: Block[]; replyTo?: string; item?: Record<string, unknown>; failing?: string; truncated?: boolean; quoteHidden?: boolean; meanwhile?: (id: string) => Promise<unknown> };

    async function clubScene(people: number) {
      const ids = Array.from({ length: people }, () => randomUUID());
      const [club, cycle] = [randomUUID(), randomUUID()];
      const sockets = await Promise.all(ids.map((id) => rt.connect(id, { scope: "club", clubId: club })));
      async function post(author: string, { members = ids, blocks = [], replyTo, item = {}, failing, truncated, quoteHidden, meanwhile }: Club = {}) {
        const id = randomUUID();
        const quoted = replyTo && { parent_id: randomUUID(), parent: { id: randomUUID(), user_id: replyTo, name: "Bia", preview: "spoiler citado", deleted: false, spoiler: false } };
        const message = threadItem({ id, club_id: club, thread_id: cycle, user_id: author, ...quoted, ...item });
        const table = (name: string, rows: Record<string, unknown>[]) => ({
          [`GET ${name}`]: (call: PostgrestCall) => (failing === name ? { status: 503, body: { message: "asleep" } } : { body: rows.slice(0, Number(call.query.get("limit") ?? 1000)) }),
        });
        const filler = truncated ? Array.from({ length: 400 }, () => ({ user_id: randomUUID(), blocked_user_id: author })) : [];
        const start = rt.calls.length;
        const seen = sockets.map((socket) => socket.changes().length);
        serve(rt, {
          "POST rpc/post_thread_message": { body: message },
          ...table("club_memberships", members.map((user_id) => ({ user_id }))),
          ...table("user_blocks", [...filler, ...blocks.map(([user_id, blocked_user_id]) => ({ user_id, blocked_user_id }))]),
          "GET club_comments": (call) => ({ body: !quoteHidden && callerOf(call) === author && call.query.get("id") === `eq.${message.parent_id}` ? [{ id: message.parent_id }] : [] }),
          "GET user_notifications": async () => {
            await meanwhile?.(id);
            return { body: [] };
          },
        });
        assert.equal((await write(rt, author, "cycle-comments", { action: "create", args: { thread_id: cycle, message_body: "oi" } })).status, 200);
        const got = await Promise.all(
          sockets.map(async (socket, index) => {
            const at = seen[index] + (meanwhile ? 1 : 0);
            const event = await socket.nextChange(at + 1);
            assert.deepEqual(event.new, { id, club_id: club, cycle_id: cycle }, "everyone gets the ids");
            const frame = socket.changes()[at] as unknown as { message?: Record<string, unknown> };
            assert.equal(socket.messages.at(-1)?.includes("triste"), Boolean(frame.message));
            if (frame.message) assert.deepEqual(frame.message, message);
            return Boolean(frame.message);
          }),
        );
        return { got, calls: rt.calls.slice(start) };
      }
      return { ids, club, sockets, post, close: () => sockets.forEach((socket) => socket.close()) };
    }

    it("goes to the active members, who then need no read, asking the database with the service role", async () => {
      const scene = await clubScene(3);
      const { got, calls } = await scene.post(scene.ids[0]);
      assert.deepEqual(got, [true, true, true]);
      const asked = calls.filter((call) => call.method === "GET" && !["notification_outbox"].includes(call.path));
      assert.deepEqual(asked.map((call) => call.path).sort(), ["club_memberships", "user_blocks", "user_notifications"]);
      for (const call of asked) await assertServiceToken(call.authorization, await rt.mf.dispatchFetch("https://api.test/.well-known/jwks.json"));
      const members = asked.find((call) => call.path === "club_memberships")!;
      assert.deepEqual([members.query.get("club_id"), members.query.get("status"), members.query.get("select")], [`eq.${scene.club}`, "eq.active", "user_id"]);
      scene.close();
    });

    it("never goes to who blocked the author, nor to who the author blocked", async () => {
      const scene = await clubScene(4);
      const [author, blocker, blocked] = scene.ids;
      const { got, calls } = await scene.post(author, { blocks: [[blocker, author], [author, blocked]] });
      assert.deepEqual(got, [false, false, false, true]);
      const asked = calls.find((call) => call.path === "user_blocks")!;
      assert.equal(asked.query.get("or"), `(user_id.in.(${author}),blocked_user_id.in.(${author}))`);
      scene.close();
    });

    it("never goes to who has a block with the person quoted, on either side", async () => {
      const scene = await clubScene(5);
      const [author, quoted, blocker, blocked] = scene.ids;
      const { got, calls } = await scene.post(author, { replyTo: quoted, blocks: [[blocker, quoted], [quoted, blocked]] });
      assert.deepEqual(got, [true, false, false, false, true]);
      assert.equal(calls.find((call) => call.path === "user_blocks")!.query.get("or"), `(user_id.in.(${author},${quoted}),blocked_user_id.in.(${author},${quoted}))`);
      scene.close();
    });

    it("never goes to a socket whose owner is no longer an active member", async () => {
      const scene = await clubScene(3);
      const { got } = await scene.post(scene.ids[0], { members: scene.ids.slice(0, 2) });
      assert.deepEqual(got, [true, true, false]);
      scene.close();
    });

    it("goes to nobody when the audience is not certain", async () => {
      const scene = await clubScene(2);
      const [author, other] = scene.ids;
      const doubts: Record<string, Club> = {
        "the members did not answer": { failing: "club_memberships" },
        "the blocks did not answer": { failing: "user_blocks" },
        "there may be more blocks than were read": { truncated: true },
        "the author is not in the list": { members: [other] },
        "the person quoted is not in the club": { replyTo: randomUUID() },
        "the author cannot read what they quote": { replyTo: other, quoteHidden: true },
        "the quote is missing": { item: { parent_id: randomUUID() } },
        "the message already has reactions, which are different for each person": { item: { reactions: [{ emoji: "🔥", count: 1, mine: true, user_ids: [author] }] } },
      };
      for (const [doubt, club] of Object.entries(doubts)) assert.deepEqual((await scene.post(author, club)).got, [false, false], doubt);
      scene.close();
    });

    it("goes to nobody once the message was deleted, even when the deletion went out first", async () => {
      const scene = await clubScene(2);
      const { got } = await scene.post(scene.ids[0], {
        meanwhile: (id) =>
          rt.post("/v1/realtime/internal/broadcast", { scope: "club", target: scene.club, event: { table: "club_comments", eventType: "DELETE", new: {}, old: { id, club_id: scene.club } } }, { authorization: `Bearer ${BROADCAST_SECRET}` }),
      });
      assert.deepEqual(got, [false, false]);
      assert.deepEqual((await scene.post(scene.ids[0])).got, [true, true], "other messages still carry theirs");
      scene.close();
    });

    it("does not leave through the internal route, an edit, a reaction or a deletion", async () => {
      const scene = await clubScene(2);
      const [author] = scene.ids;
      const [id, cycle] = [randomUUID(), randomUUID()];
      const row = { id, club_id: scene.club, cycle_id: cycle, user_id: author, body: "triste" };
      const message = threadItem({ ...row, thread_id: cycle });
      const headers = { authorization: `Bearer ${BROADCAST_SECRET}` };
      const event = { table: "club_comments", eventType: "INSERT", new: row, old: {} };
      assert.equal((await rt.post("/v1/realtime/internal/broadcast", { scope: "club", target: scene.club, event, message, content: { message, readers: scene.ids } }, headers)).status, 200);
      serve(rt, {
        "GET club_comments": { body: [row] },
        "GET club_memberships": { body: scene.ids.map((user_id) => ({ user_id })) },
        "GET user_blocks": { body: [] },
        "POST rpc/edit_thread_message": { body: message },
        "POST rpc/delete_thread_message": { status: 204 },
        "POST rpc/set_thread_reaction_outcome": { body: { enabled: true, changed: true, id: randomUUID(), club_id: scene.club, thread_id: cycle } },
      });
      await write(rt, author, "cycle-comments", { action: "edit", args: { message_id: id, message_body: "triste" } });
      await scene.sockets[1].nextChange(2);
      await write(rt, author, "comment-reactions", { action: "add", args: { message_id: id, reaction: "🔥" } });
      await scene.sockets[1].nextChange(3);
      await write(rt, author, "cycle-comments", { action: "delete", args: { message_id: id } });
      await scene.sockets[1].nextChange(4);
      for (const raw of scene.sockets.flatMap((socket) => socket.messages)) assert.equal(raw.includes("triste") || raw.includes('"message"'), false, raw);
      scene.close();
    });
  });

  it("delivers only the notifications belonging to each meeting, cycle or invite write", async () => {
    const [club, actor, member, meeting, cycle] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const inbox = await rt.connect(member, { scope: "user" });
    const lookups: PostgrestCall[] = [];
    let updated = false;
    serve(rt, {
      "POST rpc/create_club_meeting": { body: { id: meeting } },
      "POST rpc/update_club_meeting": () => {
        updated = true;
        return { body: { id: meeting } };
      },
      "POST rpc/cancel_club_meeting": { body: { id: meeting } },
      "GET club_meetings": { body: [{ id: meeting, club_id: club, title: "Encontro" }] },
      "POST rpc/set_scoped_club_game": { body: { ok: true } },
      "GET club_cycles": { body: [{ id: cycle, club_id: club, month: "2026-12" }] },
      "GET club_memberships": (call) => (call.query.get("club_id") ? { body: ownMembership(call) } : { body: [] }),
      "POST rpc/accept_club_invite_outcome": { body: { club_id: club, changed: true } },
      "GET user_notifications": (call) => {
        lookups.push(call);
        if (call.query.get("kind") === "eq.meeting_changed" && !updated) return { body: [] };
        return { body: [{ id: `b0000000-0000-4000-8000-00000000000${lookups.length}`, user_id: member }] };
      },
    });
    const started = Date.now();
    assert.equal((await write(rt, actor, "club-meetings", { action: "create", args: { target_club: club, meeting_mode: "in_person" } })).status, 200);
    assert.deepEqual((await inbox.nextChange(1)).new, { id: "b0000000-0000-4000-8000-000000000001", user_id: member });
    assert.equal(lookups[0].query.get("dedupe_key"), `in.(meeting-proposed:${meeting},meeting-scheduled:${meeting},meeting-created:${meeting})`);
    const since = Date.parse(String(lookups[0].query.get("created_at")).replace(/^gte\./, ""));
    assert.ok(since <= started && since >= started - 10_000, String(lookups[0].query.get("created_at")));
    assert.equal(lookups[0].query.get("limit"), "100");

    assert.equal((await write(rt, actor, "club-meetings", { action: "update", args: { target_meeting: meeting, changes: { starts_at: "2026-12-20T20:00:00Z" } } })).status, 200);
    assert.deepEqual((await inbox.nextChange(2)).new, { id: "b0000000-0000-4000-8000-000000000003", user_id: member });
    assert.equal(lookups[2].query.get("kind"), "eq.meeting_changed");
    assert.equal(lookups[2].query.get("payload->>meeting_id"), `eq.${meeting}`);
    assert.equal(lookups[2].query.get("club_id"), `eq.${club}`);

    assert.equal((await write(rt, actor, "club-meetings", { action: "cancel", args: { target_meeting: meeting } })).status, 200);
    assert.deepEqual((await inbox.nextChange(3)).new, { id: "b0000000-0000-4000-8000-000000000004", user_id: member });
    assert.equal(lookups[3].query.get("dedupe_key"), `eq.meeting-cancelled:${meeting}`);

    assert.equal((await write(rt, actor, "club-cycles", { action: "set-game", args: { target_club: club, selected_game_id: "g1", mode: "next" } })).status, 200);
    assert.deepEqual((await inbox.nextChange(4)).new, { id: "b0000000-0000-4000-8000-000000000005", user_id: member });
    assert.equal(lookups[4].query.get("dedupe_key"), `eq.cycle-started:${cycle}`);

    assert.equal((await write(rt, actor, "club-memberships", { action: "join", args: { invite_hash: "hash" } })).status, 200);
    assert.deepEqual((await inbox.nextChange(5)).new, { id: "b0000000-0000-4000-8000-000000000006", user_id: member });
    assert.equal(lookups[5].query.get("kind"), "eq.invite_accepted");
    assert.equal(lookups[5].query.get("actor_id"), `eq.${actor}`);
    assert.equal(lookups[5].query.get("club_id"), `eq.${club}`);
    assert.equal(new Set(lookups.map((call) => call.authorization)).size, 1);
    inbox.close();
  });

  it("does not re-emit prior meeting_changed notifications on a title-only edit within the lookback window", async () => {
    const [club, actor, member, meeting] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const inbox = await rt.connect(member, { scope: "user" });
    const earlierId = "c0000000-0000-4000-8000-000000000001";
    const freshId = "c0000000-0000-4000-8000-000000000002";
    const rows = [{ id: earlierId, user_id: member }];
    serve(rt, {
      "POST rpc/update_club_meeting": (call) => {
        const changes = (call.body as { changes?: Record<string, unknown> }).changes ?? {};
        if ("starts_at" in changes) rows.push({ id: freshId, user_id: member });
        return { body: { id: meeting } };
      },
      "GET club_meetings": { body: [{ id: meeting, club_id: club, title: "Encontro" }] },
      "GET user_notifications": () => ({ body: [...rows] }),
    });
    assert.equal((await write(rt, actor, "club-meetings", { action: "update", args: { target_meeting: meeting, changes: { title: "Só título" } } })).status, 200);
    assert.deepEqual(await quiet(inbox), [0]);

    assert.equal((await write(rt, actor, "club-meetings", { action: "update", args: { target_meeting: meeting, changes: { starts_at: "2026-12-21T20:00:00Z" } } })).status, 200);
    assert.deepEqual((await inbox.nextChange(1)).new, { id: freshId, user_id: member });
    assert.deepEqual(await quiet(inbox), [1]);
    inbox.close();
  });

  it("skips club_cycles broadcast when PostgREST readback fails with 503 instead of emitting a false DELETE", async () => {
    const [club, actor, event] = [randomUUID(), randomUUID(), randomUUID()];
    const room = await rt.connect(actor, { scope: "club", clubId: club });
    serve(rt, {
      "GET club_cycle_changes": { body: [{ club_id: club }] },
      "POST rpc/scoped_cycle_redo": { body: { ok: true } },
      "GET club_cycles": { status: 503, body: { message: "unavailable" } },
    });
    assert.equal((await write(rt, actor, "club-cycles", { action: "redo", args: { change_event_id: event } })).status, 200);
    assert.deepEqual(await quiet(room), [0]);
    room.close();
  });

  it("relies on transactional outcome for reactions and invites with zero pre-reads and preserves HTTP response contracts", async () => {
    const [club, actor, message, cycle, reactionId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const inbox = await rt.connect(actor, { scope: "user" });
    const room = await rt.connect(actor, { scope: "club", clubId: club });
    let reacted = false;
    let joined = false;
    const preReads: PostgrestCall[] = [];
    rt.handlers.splice(0, rt.handlers.length, (call) => {
      const key = `${call.method} ${call.path}`;
      if (key === "GET user_notifications" && joined) return { body: [] };
      if (call.method === "GET") {
        preReads.push(call);
        return { status: 503, body: { message: "unexpected pre-read" } };
      }
      if (key === "POST rpc/set_thread_reaction_outcome") {
        const wanted = Boolean((call.body as { enabled: boolean }).enabled);
        const changed = reacted !== wanted;
        reacted = wanted;
        return { body: { enabled: wanted, changed, id: changed ? reactionId : null, club_id: club, thread_id: cycle } };
      }
      if (key === "POST rpc/accept_club_invite_outcome") {
        const changed = !joined;
        joined = true;
        return { body: { club_id: club, changed } };
      }
      return undefined;
    });

    const removeEmpty = await write(rt, actor, "comment-reactions", { action: "remove", args: { message_id: message, reaction: "🔥" } });
    assert.equal(removeEmpty.status, 200);
    assert.equal(await removeEmpty.json(), false);
    assert.deepEqual(await quiet(room), [0]);

    const add = await write(rt, actor, "comment-reactions", { action: "add", args: { message_id: message, reaction: "🔥" } });
    assert.equal(add.status, 200);
    assert.equal(await add.json(), true);
    assert.equal((await room.nextChange(1)).eventType, "INSERT");

    const addDup = await write(rt, actor, "comment-reactions", { action: "add", args: { message_id: message, reaction: "🔥" } });
    assert.equal(addDup.status, 200);
    assert.equal(await addDup.json(), true);

    const remove = await write(rt, actor, "comment-reactions", { action: "remove", args: { message_id: message, reaction: "🔥" } });
    assert.equal(remove.status, 200);
    assert.equal(await remove.json(), false);
    assert.equal((await room.nextChange(2)).eventType, "DELETE");

    const joinFirst = await write(rt, actor, "club-memberships", { action: "join", args: { invite_hash: "hash" } });
    assert.equal(joinFirst.status, 200);
    assert.equal(await joinFirst.json(), club);
    assert.equal((await inbox.nextChange(1)).eventType, "INSERT");

    const joinRepeat = await write(rt, actor, "club-memberships", { action: "join", args: { invite_hash: "hash" } });
    assert.equal(joinRepeat.status, 200);
    assert.equal(await joinRepeat.json(), club);

    assert.deepEqual(await quiet(inbox, room), [1, 2]);
    assert.equal(preReads.length, 0);
    inbox.close();
    room.close();
  });

  it("does not duplicate a meeting_changed notification when title and schedule edits overlap", async () => {
    const [club, actor, member, meeting] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const inbox = await rt.connect(member, { scope: "user" });
    const freshId = "d0000000-0000-4000-8000-000000000001";
    const rows: Array<{ id: string; user_id: string }> = [];
    let holdTitle = () => undefined;
    let releaseTitle = () => undefined;
    const titleEntered = new Promise<void>((resolve) => {
      holdTitle = () => resolve();
    });
    const titleGate = new Promise<void>((resolve) => {
      releaseTitle = () => resolve();
    });
    let notifLookups = 0;
    rt.handlers.splice(0, rt.handlers.length, async (call) => {
      const key = `${call.method} ${call.path}`;
      if (key === "GET club_meetings") return { body: [{ id: meeting, club_id: club, title: "Encontro" }] };
      if (key === "GET user_notifications") {
        notifLookups += 1;
        return { body: [...rows] };
      }
      if (key === "POST rpc/update_club_meeting") {
        const changes = (call.body as { changes?: Record<string, unknown> }).changes ?? {};
        if ("title" in changes) {
          holdTitle();
          await titleGate;
        } else if ("starts_at" in changes) {
          rows.push({ id: freshId, user_id: member });
        }
        return { body: { id: meeting } };
      }
      return undefined;
    });

    const titleWrite = write(rt, actor, "club-meetings", { action: "update", args: { target_meeting: meeting, changes: { title: "Só título" } } });
    await titleEntered;
    assert.equal((await write(rt, actor, "club-meetings", { action: "update", args: { target_meeting: meeting, changes: { starts_at: "2026-12-22T20:00:00Z" } } })).status, 200);
    assert.deepEqual((await inbox.nextChange(1)).new, { id: freshId, user_id: member });
    releaseTitle();
    assert.equal((await titleWrite).status, 200);
    assert.deepEqual(await quiet(inbox), [1]);
    assert.equal(notifLookups, 2);
    inbox.close();
  });

  it("refuses minting a new ticket after logout even before the access token expires, and attaches one shared id per broadcast", async () => {
    const [club, user] = [randomUUID(), randomUUID()];
    const active = await rt.session(user);
    const first = await rt.connect(user, { scope: "club", clubId: club }, {}, active.headers);
    const second = await rt.connect(user, { scope: "club", clubId: club }, {}, active.headers);
    assert.equal(
      (
        await rt.post(
          "/v1/realtime/internal/broadcast",
          { scope: "club", target: club, event: { table: "club_cycles", eventType: "UPDATE", new: { club_id: club, id: "cy1" }, old: {} } },
          { authorization: `Bearer ${BROADCAST_SECRET}` },
        )
      ).status,
      200,
    );
    await first.nextChange();
    await second.nextChange();
    const firstFrame = JSON.parse(first.messages.find((raw) => raw.includes('"type":"change"'))!) as { id?: string };
    const secondFrame = JSON.parse(second.messages.find((raw) => raw.includes('"type":"change"'))!) as { id?: string };
    assert.ok(typeof firstFrame.id === "string" && firstFrame.id.length > 0);
    assert.equal(firstFrame.id, secondFrame.id);

    assert.equal((await rt.post("/v1/auth/logout", { scope: "current", refresh_token: active.refreshToken })).status, 204);
    assert.equal((await first.waitClosed()).code, 4001);
    assert.equal((await second.waitClosed()).code, 4001);
    assert.equal((await rt.ticket(user, { scope: "club", clubId: club }, active.headers)).response.status, 401);
    assert.equal((await rt.ticket(user, { scope: "user" }, active.headers)).response.status, 401);
  });

  it("skips broadcasts when nothing changed: zero notifications read, an already-active club, an existing reaction", async () => {
    const [club, actor, message, cycle, reactionId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const inbox = await rt.connect(actor, { scope: "user" });
    const room = await rt.connect(actor, { scope: "club", clubId: club });
    let active = true;
    let count = 0;
    let reacted = true;
    rt.handlers.splice(0, rt.handlers.length, (call) => {
      const key = `${call.method} ${call.path}`;
      if (key === "GET club_memberships") return { body: ownMembership(call) };
      if (key === "POST rpc/mark_notifications_read") return { body: count };
      if (key === "POST rpc/accept_club_invite_outcome") return { body: { club_id: club, changed: !active } };
      if (key === "POST rpc/set_thread_reaction_outcome") {
        return { body: { enabled: true, changed: !reacted, id: !reacted ? reactionId : null, club_id: club, thread_id: cycle } };
      }
      return undefined;
    });
    assert.equal((await write(rt, actor, "notifications", { action: "read", args: {} })).status, 200);
    assert.equal((await write(rt, actor, "club-memberships", { action: "join", args: { invite_hash: "hash" } })).status, 200);
    assert.equal((await write(rt, actor, "comment-reactions", { action: "add", args: { message_id: message, reaction: "🔥" } })).status, 200);
    assert.deepEqual(await quiet(inbox, room), [0, 0]);

    count = 3;
    active = false;
    reacted = false;
    await write(rt, actor, "notifications", { action: "read", args: {} });
    await write(rt, actor, "club-memberships", { action: "join", args: { invite_hash: "hash" } });
    await write(rt, actor, "comment-reactions", { action: "add", args: { message_id: message, reaction: "🔥" } });
    const first = await inbox.nextChange(1);
    const second = await inbox.nextChange(2);
    const seen = [first, second].map((event) => `${event.table}:${event.eventType}`).sort();
    assert.deepEqual(seen, ["club_memberships:INSERT", "user_notifications:UPDATE"]);
    assert.deepEqual((await room.nextChange()).new, { id: reactionId, comment_id: message, club_id: club, cycle_id: cycle });
    inbox.close();
    room.close();
  });
});
