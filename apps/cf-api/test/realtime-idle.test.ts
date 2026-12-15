import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { AUTH_EXP_CAP_MS } from "../src/realtime/ticket";
import { BROADCAST_SECRET, callerOf, startRealtime, type PostgrestCall, type RealtimeServer, type TestSocket } from "./realtime-harness";

const RENEWAL_MS = AUTH_EXP_CAP_MS - 30_000;
const HOUR = 3_600_000;
const BOUND_MS = 6 * HOUR;

describe("an idle club tab and Neon", () => {
  let rt: RealtimeServer;
  let club: string;
  let members: Set<string>;
  let hold: Promise<void> | null;
  let onLookup: (() => void) | null;

  before(async () => {
    rt = await startRealtime();
  });
  after(async () => {
    await rt.dispose();
  });
  beforeEach(() => {
    club = randomUUID();
    members = new Set();
    hold = null;
    onLookup = null;
    rt.handlers.splice(0, rt.handlers.length, async (call) => {
      if (call.method === "POST" && call.path === "rpc/manage_club_member") {
        members.delete(String((call.body as { target_user: string }).target_user));
        return { status: 204 };
      }
      if (call.method !== "GET" || call.path !== "club_memberships") return undefined;
      const body = rowsFor(call);
      onLookup?.();
      await hold;
      return { body };
    });
  });

  function rowsFor(call: PostgrestCall) {
    assert.equal(call.query.get("club_id"), `eq.${club}`);
    assert.equal(call.query.get("status"), "eq.active");
    return members.has(callerOf(call) ?? "") ? [...members].map((user_id) => ({ user_id })) : [];
  }

  const join = (...users: string[]) => users.forEach((user) => members.add(user));
  const neonCallsDuring = async (run: () => Promise<unknown>) => {
    const start = rt.calls.length;
    await run();
    return rt.calls.length - start;
  };
  const ticketStatus = async (user: string) => (await rt.ticket(user, { scope: "club", clubId: club })).response.status;
  const enter = (user: string) => rt.connect(user, { scope: "club", clubId: club });
  const manage = async (admin: string, user: string, action: string) =>
    assert.equal(
      (await rt.post("/v1/realtime/writes/club-memberships", { action: "manage", args: { target_club: club, target_user: user, action } }, await rt.bearer(admin))).status,
      204,
    );

  async function renew(user: string, socket: TestSocket): Promise<TestSocket> {
    await rt.advance(RENEWAL_MS);
    const next = await enter(user);
    socket.close();
    return next;
  }

  it("asks Neon once, then renews its ticket for hours without another request", async () => {
    const user = randomUUID();
    join(user);
    let socket!: TestSocket;
    assert.equal(await neonCallsDuring(async () => (socket = await enter(user))), 1);
    const renewals = Math.floor(BOUND_MS / RENEWAL_MS);
    assert.equal(renewals, 24);
    assert.equal(
      await neonCallsDuring(async () => {
        for (let i = 0; i < renewals; i += 1) socket = await renew(user, socket);
      }),
      0,
    );
    assert.equal(await neonCallsDuring(async () => (socket = await renew(user, socket))), 1);
    socket.close();
  });

  it("costs one request for the whole club, however many members keep a tab open", async () => {
    const users = Array.from({ length: 15 }, () => randomUUID());
    join(...users);
    assert.equal(
      await neonCallsDuring(async () => {
        for (const user of users) assert.equal(await ticketStatus(user), 200);
      }),
      1,
    );
  });

  it("asks again for someone the last answer did not list, so a new member enters at once and a stranger never does", async () => {
    const [user, newcomer, stranger] = [randomUUID(), randomUUID(), randomUUID()];
    join(user);
    assert.equal(await ticketStatus(user), 200);
    assert.equal(await ticketStatus(newcomer), 403);
    join(newcomer);
    assert.equal(await ticketStatus(newcomer), 200);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(stranger), 403)), 1);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(stranger), 403)), 1);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(user), 200)), 0);
  });

  for (const [action, byWhom] of [["removed", "admin"], ["banned", "admin"], ["leave", "member"]] as const) {
    it(`closes the socket and refuses the renewal at once when a membership ends as ${action} through the Worker`, async () => {
      const [admin, user] = [randomUUID(), randomUUID()];
      join(admin, user);
      const socket = await enter(user);
      await manage(byWhom === "admin" ? admin : user, user, action);
      assert.equal((await socket.waitClosed()).code, 4003);
      assert.equal(await ticketStatus(user), 403);
      assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(admin), 200)), 0);
    });
  }

  it("asks once per member when the database shows each of them only their own row, as in an archived club", async () => {
    const users = [randomUUID(), randomUUID()];
    join(...users);
    rt.handlers.unshift((call) => {
      const caller = rowsFor(call).length ? callerOf(call) : undefined;
      return { body: caller ? [{ user_id: caller }] : [] };
    });
    const enterAll = async () => {
      for (const user of users) assert.equal(await ticketStatus(user), 200);
    };
    assert.equal(await neonCallsDuring(enterAll), 2);
    await rt.advance(RENEWAL_MS);
    assert.equal(await neonCallsDuring(enterAll), 0);
  });

  it("lets a member removed and invited back in again", async () => {
    const [admin, user] = [randomUUID(), randomUUID()];
    join(admin, user);
    assert.equal(await ticketStatus(user), 200);
    await manage(admin, user, "removed");
    assert.equal(await ticketStatus(user), 403);
    join(user);
    assert.equal(await ticketStatus(user), 200);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(user), 200)), 0);
  });

  it("stops a member removed straight in the database within six hours plus one ticket", async () => {
    const [user, other] = [randomUUID(), randomUUID()];
    join(user, other);
    let socket = await enter(user);
    let elapsed = 0;
    members.delete(user);
    for (;;) {
      await rt.advance(RENEWAL_MS);
      elapsed += RENEWAL_MS;
      const minted = await rt.ticket(user, { scope: "club", clubId: club });
      if (minted.response.status !== 200) {
        assert.equal(minted.response.status, 403);
        break;
      }
      const next = await rt.open(minted.json.url);
      socket.close();
      socket = next;
      assert.ok(elapsed < BOUND_MS, `renewed ${elapsed / HOUR} h after the last check`);
    }
    assert.ok(elapsed >= BOUND_MS && elapsed < BOUND_MS + RENEWAL_MS);
    await rt.advance(AUTH_EXP_CAP_MS - RENEWAL_MS);
    await rt.post(
      "/v1/realtime/internal/broadcast",
      { scope: "club", target: club, event: { table: "club_cycles", eventType: "UPDATE", new: { club_id: club }, old: {} } },
      { authorization: `Bearer ${BROADCAST_SECRET}` },
    );
    assert.deepEqual(await socket.waitClosed(), { code: 4001, reason: "session_expired" });
    assert.equal(socket.changes().length, 0);
  });

  it("does not remember a member whose removal overtook the lookup, even when another member asked", async () => {
    for (const asker of ["the removed member", "another member"]) {
      const [admin, user, other] = [randomUUID(), randomUUID(), randomUUID()];
      club = randomUUID();
      members = new Set([admin, user, other]);
      let release = () => undefined as void;
      hold = new Promise((resolve) => (release = resolve));
      const entered = new Promise<void>((resolve) => (onLookup = resolve));
      const inFlight = rt.ticket(asker === "another member" ? other : user, { scope: "club", clubId: club });
      await entered;
      await new Promise((resolve) => setTimeout(resolve, 5));
      await manage(admin, user, "banned");
      await new Promise((resolve) => setTimeout(resolve, 50));
      release();
      hold = null;
      const { response, json } = await inFlight;
      if (asker === "the removed member" && response.status === 200) assert.equal((await rt.upgrade(json.url)).status, 403);
      assert.equal(await ticketStatus(user), 403, asker);
    }
  });

  it("forgets a member removed straight in the database as soon as another answer lists the club without them", async () => {
    const [user, other, newcomer] = [randomUUID(), randomUUID(), randomUUID()];
    join(user, other);
    assert.equal(await ticketStatus(user), 200);
    members.delete(user);
    join(newcomer);
    assert.equal(await ticketStatus(newcomer), 200);
    assert.equal(await ticketStatus(user), 403);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(other), 200)), 0);
  });

  it("keeps the newest answer when an older one arrives last", async () => {
    const [user, early, late] = [randomUUID(), randomUUID(), randomUUID()];
    join(user, early);
    let release = () => undefined as void;
    hold = new Promise((resolve) => (release = resolve));
    const entered = new Promise<void>((resolve) => (onLookup = resolve));
    const inFlight = rt.ticket(early, { scope: "club", clubId: club });
    await entered;
    hold = null;
    members.delete(user);
    join(late);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(await ticketStatus(late), 200);
    release();
    assert.equal((await inFlight).response.status, 200);
    assert.equal(await ticketStatus(user), 403);
    assert.equal(await neonCallsDuring(async () => assert.equal(await ticketStatus(late), 200)), 0);
  });

  it("drops a lookup so slow that the record of a removal may be gone when it answers", async () => {
    const [admin, user, other] = [randomUUID(), randomUUID(), randomUUID()];
    join(admin, user, other);
    let release = () => undefined as void;
    hold = new Promise((resolve) => (release = resolve));
    const entered = new Promise<void>((resolve) => (onLookup = resolve));
    const inFlight = rt.ticket(other, { scope: "club", clubId: club });
    await entered;
    await manage(admin, user, "removed");
    await new Promise((resolve) => setTimeout(resolve, 50));
    await rt.advance(70_000);
    await manage(admin, randomUUID(), "removed");
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    hold = null;
    assert.equal((await inFlight).response.status, 401);
    assert.equal(await ticketStatus(user), 403);
  });

  it("answers 503 and remembers nothing while Neon is down, and keeps known members connected", async () => {
    const [known, unknown] = [randomUUID(), randomUUID()];
    join(known);
    assert.equal(await ticketStatus(known), 200);
    rt.handlers.splice(0, rt.handlers.length, () => ({ status: 500, body: { message: "down" } }));
    assert.equal(await ticketStatus(known), 200);
    assert.equal(await ticketStatus(unknown), 503);
    assert.equal(await ticketStatus(unknown), 503);
  });
});
