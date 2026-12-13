import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Env } from "../src/env";
import { base64url } from "../src/crypto";
import { mintTicket, TICKET_HKDF_INFO, TICKET_TTL_SECONDS, verifyTicket } from "../src/realtime/ticket";
import { createHarness, WEB_ORIGIN } from "./harness";
import {
  BROADCAST_SECRET,
  startRealtime,
  TOKEN_ENV,
  type ChangeFrame,
  type PostgrestCall,
  type PostgrestReply,
  type RealtimeServer,
  type TestSocket,
} from "./realtime-harness";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const SECRET_ENV = { ...TOKEN_ENV, REALTIME_TICKET_SECRET: "ticket-secret-0123456789abcdef" } as Env;

function subOf(authorization: string | null) {
  const token = authorization?.replace(/^Bearer /, "") ?? "";
  return (JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString() || "{}") as { sub?: string }).sub;
}

function claimsOf(ticket: string) {
  return JSON.parse(Buffer.from(ticket.split(".")[0], "base64url").toString()) as Record<string, unknown>;
}

describe("realtime tickets", () => {
  const user = randomUUID();
  const club = randomUUID();

  it("signs a 60 s ticket that verifies only for its scope and target", async () => {
    const { ticket, claims } = await mintTicket(TOKEN_ENV, { userId: user, scope: "club", target: club }, NOW);
    assert.equal(claims.exp, NOW / 1000 + TICKET_TTL_SECONDS);
    assert.deepEqual(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "club", target: club }), claims);
    assert.deepEqual(await verifyTicket(TOKEN_ENV, ticket, NOW + 59_000, { scope: "club", target: club.toUpperCase() }), claims);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW + 60_000, { scope: "club", target: club }), null);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "club", target: randomUUID() }), null);
    assert.equal(await verifyTicket(TOKEN_ENV, ticket, NOW, { scope: "user", target: club }), null);
  });

  it("refuses tampered payloads, signatures and tickets minted too far ahead", async () => {
    const { ticket } = await mintTicket(TOKEN_ENV, { userId: user, scope: "club", target: club }, NOW);
    const [payload, signature] = ticket.split(".");
    const forged = base64url(new TextEncoder().encode(JSON.stringify({ ...claimsOf(ticket), sub: randomUUID() })));
    const flipped = `${signature.slice(0, -2)}${signature.endsWith("AA") ? "BB" : "AA"}`;
    for (const bad of [`${forged}.${signature}`, `${payload}.${flipped}`, `${payload}.`, payload, `${ticket}.x`, "", "a".repeat(2000)]) {
      assert.equal(await verifyTicket(TOKEN_ENV, bad, NOW, { scope: "club", target: club }), null, bad.slice(0, 40));
    }
    const future = await mintTicket(TOKEN_ENV, { userId: user, scope: "club", target: club }, NOW + 120_000);
    assert.equal(await verifyTicket(TOKEN_ENV, future.ticket, NOW, { scope: "club", target: club }), null);
  });

  it("derives its key with HKDF from the JWT key, or uses REALTIME_TICKET_SECRET, never the raw JWT key", async () => {
    const derived = await mintTicket(TOKEN_ENV, { userId: user, scope: "user", target: user }, NOW);
    const secret = await mintTicket(SECRET_ENV, { userId: user, scope: "user", target: user }, NOW);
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

  it("refuses a user ticket whose target is not its subject, even when correctly signed", async () => {
    const forged = await mintTicket(TOKEN_ENV, { userId: user, scope: "user", target: randomUUID() }, NOW);
    assert.equal(await verifyTicket(TOKEN_ENV, forged.ticket, NOW, { scope: "user", target: String(forged.claims.target) }), null);
  });

  it("accepts goty editions 2020 to 2100 only", async () => {
    const good = await mintTicket(TOKEN_ENV, { userId: user, scope: "goty", target: "2026" }, NOW);
    assert.ok(await verifyTicket(TOKEN_ENV, good.ticket, NOW, { scope: "goty", target: "2026" }));
    const bad = await mintTicket(TOKEN_ENV, { userId: user, scope: "goty", target: "2101" }, NOW);
    assert.equal(await verifyTicket(TOKEN_ENV, bad.ticket, NOW, { scope: "goty", target: "2101" }), null);
  });
});

type Membership = (call: PostgrestCall) => boolean;

function serve(rt: RealtimeServer, routes: Record<string, PostgrestReply | ((call: PostgrestCall) => PostgrestReply | undefined)>, member: Membership = () => true) {
  rt.handlers.splice(0, rt.handlers.length, (call) => {
    if (call.method === "GET" && call.path === "club_memberships") return { body: member(call) ? [{ club_id: call.query.get("club_id")?.slice(3) }] : [] };
    const route = routes[`${call.method} ${call.path}`];
    return typeof route === "function" ? route(call) : route;
  });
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
      serve(rt, {}, (call) => call.query.get("user_id") === `eq.${caller}` && call.query.get("status") === "eq.active");
      const before = rt.calls.length;
      assert.equal((await rt.ticket(caller, { scope: "club", clubId: club })).response.status, 200);
      const check = rt.calls[before];
      assert.equal(check.path, "club_memberships");
      assert.equal(check.query.get("club_id"), `eq.${club}`);
      assert.equal(subOf(check.authorization), caller);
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
    it("checks Origin: the web origin and a native client without Origin connect, a foreign origin does not", async () => {
      const user = randomUUID();
      for (const [headers, status] of [
        [{ origin: "https://evil.test" }, 403],
        [{ origin: WEB_ORIGIN }, 101],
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
      const expired = await mintTicket(TOKEN_ENV, { userId: user, scope: "club", target: club }, Date.now() - 61_000);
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
      const response = await internal({ scope: "club", target: club, disconnectUserId: removed, event: clubEvent(club, { n: 1 }) });
      assert.deepEqual(await response.json(), { delivered: 1, disconnected: 2 });
      assert.equal((await gone.waitClosed()).code, 4003);
      assert.equal((await goneTwice.waitClosed()).code, 4003);
      await internal({ scope: "club", target: club, event: clubEvent(club, { n: 2 }) });
      assert.equal((await kept.nextChange(2)).new.n, 2);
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
          "POST rpc/post_thread_message": (call) => ((call.body as { thread_kind: string }).thread_kind === "cycle" ? { body: { id: ids.message } } : { status: 400 }),
          "GET club_comments": { body: [{ id: ids.message, club_id: s.club, cycle_id: ids.cycle, user_id: s.actor, body: "oi @ana", mentioned_user_ids: [s.other] }] },
        }),
        expect: [
          { socket: "clubSocket", table: "club_comments", eventType: "INSERT", check: (event, _s, ids) => assert.equal(event.new.cycle_id, ids.cycle) },
          { socket: "otherClubSocket", table: "club_comments", eventType: "INSERT" },
          { socket: "otherSocket", table: "user_notifications", eventType: "INSERT", check: (event, s) => assert.equal(event.new.user_id, s.other) },
        ],
      },
      {
        path: "comment-reactions",
        mutation: "POST rpc/set_thread_reaction",
        body: (_s, ids) => ({ action: "add", args: { message_id: ids.message, reaction: "🔥" } }),
        routes: (s, ids) => ({
          "GET club_comments": { body: [{ id: ids.message, club_id: s.club, cycle_id: ids.cycle }] },
          "POST rpc/set_thread_reaction": { body: true },
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "comment_reactions",
            eventType: "INSERT",
            check: (event, s, ids) => assert.deepEqual(event.new, { comment_id: ids.message, club_id: s.club, cycle_id: ids.cycle, user_id: s.actor, emoji: "🔥" }),
          },
        ],
      },
      {
        path: "club-messages",
        mutation: "POST rpc/post_thread_message",
        body: (_s, ids) => ({ action: "create", args: { thread_id: ids.meeting, message_body: "vamos?", mentions: [] } }),
        routes: (s, ids) => ({
          "POST rpc/post_thread_message": (call) => ((call.body as { thread_kind: string }).thread_kind === "meeting" ? { body: { id: ids.message } } : { status: 400 }),
          "GET club_messages": { body: [{ id: ids.message, club_id: s.club, thread_id: ids.meeting, thread_kind: "meeting", user_id: s.actor, mentioned_user_ids: [s.other, s.actor] }] },
        }),
        expect: [
          { socket: "clubSocket", table: "club_messages", eventType: "INSERT", check: (event, _s, ids) => assert.equal(event.new.thread_id, ids.meeting) },
          { socket: "otherSocket", table: "user_notifications", eventType: "INSERT" },
        ],
      },
      {
        path: "club-message-reactions",
        mutation: "POST rpc/set_thread_reaction",
        body: (_s, ids) => ({ action: "remove", args: { message_id: ids.message, reaction: "👍" } }),
        routes: (s, ids) => ({
          "GET club_messages": { body: [{ id: ids.message, club_id: s.club, thread_id: ids.meeting }] },
          "POST rpc/set_thread_reaction": (call) => ((call.body as { enabled: boolean }).enabled === false ? { body: false } : { status: 400 }),
        }),
        expect: [
          {
            socket: "clubSocket",
            table: "club_message_reactions",
            eventType: "DELETE",
            check: (event, s, ids) => assert.deepEqual(event.old, { message_id: ids.message, club_id: s.club, thread_id: ids.meeting, user_id: s.actor, emoji: "👍" }),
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
        expect: [{ socket: "clubSocket", table: "club_cycles", eventType: "UPDATE", check: (event) => assert.equal(event.new.game_id, "game-1") }],
      },
      {
        path: "club-settings",
        mutation: "PATCH club_settings",
        body: (s) => ({ action: "update", args: { club_id: s.club, changes: { secret_voting: true } } }),
        routes: (s) => ({ "PATCH club_settings": { body: [{ club_id: s.club, secret_voting: true }] } }),
        expect: [{ socket: "clubSocket", table: "club_settings", eventType: "UPDATE", check: (event) => assert.equal(event.new.secret_voting, true) }],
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
        expect: [{ socket: "otherSocket", table: "club_memberships", eventType: "UPDATE", check: (event, s) => assert.deepEqual(event.new, { club_id: s.club, user_id: s.other, status: "removed" }) }],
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
        expect: [{ socket: "actorSocket", table: "user_reward_grants", eventType: "UPDATE", check: (event) => assert.equal(event.new.reward_id, "ori") }],
      },
      {
        path: "goty-events",
        mutation: "POST rpc/set_goty_event_settings",
        body: () => ({ action: "settings", args: { target_edition_year: 2026, next_status: "voting" } }),
        routes: () => ({ "POST rpc/set_goty_event_settings": { body: { edition_year: 2026, status: "voting" } } }),
        expect: [{ socket: "gotySocket", table: "goty_events", eventType: "UPDATE", check: (event) => assert.equal(event.new.status, "voting") }],
      },
      {
        path: "goty-categories",
        mutation: "POST rpc/set_goty_category_winner",
        body: (_s, ids) => ({ action: "winner", args: { target_category_id: ids.category, target_winner_nominee_id: "nominee-1" } }),
        routes: (_s, ids) => ({
          "POST rpc/set_goty_category_winner": { status: 204 },
          "GET goty_categories": { body: [{ id: ids.category, edition_year: 2026, winner_nominee_id: "nominee-1" }] },
        }),
        expect: [{ socket: "gotySocket", table: "goty_categories", eventType: "UPDATE", check: (event) => assert.equal(event.new.winner_nominee_id, "nominee-1") }],
      },
    ];

    const ids = () => Object.fromEntries(["cycle", "message", "meeting", "mentioned", "event", "notification", "grant", "category"].map((key) => [key, randomUUID()]));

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
        assert.equal(subOf(mutation.authorization), s.actor);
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
      assert.equal((await s.otherSocket.nextChange()).new.status, "banned");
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
  it("closes every realtime socket of the member when it revokes all sessions", async () => {
    const h = createHarness();
    const closed: string[] = [];
    const namespace = {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        disconnectAll: async () => {
          closed.push(id);
          return 1;
        },
      }),
    };
    (h.env as { USER_DO?: unknown }).USER_DO = namespace;
    const current = await h.signInWeb({ sub: "google-logout", email: "logout@gmail.com" });
    const other = await h.signInWeb({ sub: "google-logout", email: "logout@gmail.com" });
    assert.equal((await h.post("/v1/auth/logout", { scope: "current", refresh_token: current.refreshToken })).status, 204);
    assert.deepEqual(closed, []);
    assert.equal((await h.post("/v1/auth/logout", { scope: "all", refresh_token: other.refreshToken })).status, 204);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const userId = String(h.sqlite.prepare("SELECT user_id FROM auth_identities WHERE google_sub = 'google-logout'").get()?.user_id);
    assert.deepEqual(closed, [userId]);
  });
});
