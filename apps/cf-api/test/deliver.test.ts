import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { Env } from "../src/env";
import { deliver } from "../src/realtime/deliver";

const club = randomUUID();
const user = randomUUID();

function clubThatFails(times: number) {
  const calls = { stubs: 0, disconnects: [] as string[], broadcasts: 0 };
  const env = {
    CLUB_DO: {
      idFromName: (name: string) => name,
      get: () => {
        calls.stubs += 1;
        return {
          disconnectUser: async (userId: string) => {
            calls.disconnects.push(userId);
            if (calls.disconnects.length <= times) throw new Error("The Durable Object's code has been updated");
            return 2;
          },
          broadcast: async () => {
            calls.broadcasts += 1;
            throw new Error("broadcast failed");
          },
        };
      },
    },
  } as unknown as Env;
  return { env, calls };
}

describe("ending a member's access to the club's events", () => {
  it("tries again on a new stub, because nothing else ends it for six hours", async () => {
    const { env, calls } = clubThatFails(2);
    assert.deepEqual(await deliver(env, [{ scope: "club", target: club, disconnectUserId: user }]), { delivered: 0, disconnected: 2 });
    assert.deepEqual(calls.disconnects, [user, user, user]);
    assert.ok(calls.stubs >= 3);
  });

  it("gives up after three tries and lets the caller see the failure", async () => {
    const { env, calls } = clubThatFails(9);
    await assert.rejects(deliver(env, [{ scope: "club", target: club, disconnectUserId: user }]), /code has been updated/);
    assert.equal(calls.disconnects.length, 3);
  });

  it("does not repeat a broadcast, which members could see twice", async () => {
    const { env, calls } = clubThatFails(0);
    const event = { table: "club_cycles", eventType: "UPDATE", new: { club_id: club }, old: {} } as const;
    await assert.rejects(deliver(env, [{ scope: "club", target: club, event }]), /broadcast failed/);
    assert.equal(calls.broadcasts, 1);
  });
});
