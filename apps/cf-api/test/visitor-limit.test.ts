import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { countVisitor, VISITOR_LIMIT, type VisitorState } from "../src/durable-objects/visitor-window";
import { startRealtime, type RealtimeServer } from "./realtime-harness";

const SECRET = "visitor-secret-0123456789abcdef";
const NOON = Date.parse("2026-12-15T12:00:00Z");
const key = (n: number) => n.toString(16).padStart(32, "0");

function counter(state?: VisitorState) {
  let current = state;
  return (client: string, now: number) => {
    const { state: next, ...answer } = countVisitor(current, client, now);
    current = next;
    return answer;
  };
}

describe("the visitor window", () => {
  it("allows 60 reads a minute per client, from its first read, and says when the next one opens", () => {
    const read = counter();
    for (let i = 0; i < 60; i += 1) assert.equal(read(key(1), NOON + i * 500).verdict, "ok", `read ${i + 1}`);
    assert.deepEqual(read(key(1), NOON + 30_000), { verdict: "client", retryAfterSeconds: 30 });
    assert.equal(read(key(2), NOON + 30_000).verdict, "ok");
    assert.deepEqual(read(key(1), NOON + 59_999), { verdict: "client", retryAfterSeconds: 1 });
    assert.equal(read(key(1), NOON + 60_000).verdict, "ok");
  });

  it("allows 600 reads a minute from everyone together, counting only the ones it allowed", () => {
    const read = counter();
    for (let client = 0; client < 10; client += 1) for (let i = 0; i < 60; i += 1) assert.equal(read(key(client), NOON).verdict, "ok");
    assert.deepEqual(read(key(99), NOON + 20_000), { verdict: "everyone", retryAfterSeconds: 40 });
    assert.equal(read(key(99), NOON + 60_000).verdict, "ok");

    const greedy = counter();
    for (let i = 0; i < 660; i += 1) greedy(key(1), NOON);
    for (let client = 2; client < 11; client += 1) for (let i = 0; i < 60; i += 1) assert.equal(greedy(key(client), NOON).verdict, "ok");
    assert.equal(greedy(key(50), NOON).verdict, "everyone");
  });

  it("stops asking for the rest of the UTC day once visitors used half of the Worker's daily requests", () => {
    assert.equal(VISITOR_LIMIT.callsPerDay, 50_000);
    const read = counter({ day: Math.floor(NOON / 86_400_000), calls: 49_999, all: { startedAt: 0, hits: 0 }, clients: {} });
    assert.equal(read(key(1), NOON).verdict, "ok");
    assert.deepEqual(read(key(2), NOON), { verdict: "day", retryAfterSeconds: 12 * 3600 });
    assert.equal(read(key(2), NOON + 12 * 3_600_000).verdict, "ok");
  });

  it("forgets clients whose minute is over, so its one row stays small", () => {
    let state: VisitorState | undefined;
    for (let i = 0; i < 5_000; i += 1) state = countVisitor(state, key(i), NOON + i * 1000).state;
    assert.ok(Object.keys(state?.clients ?? {}).length <= 60);
  });
});

describe("POST /v1/limits/visitor on Miniflare", () => {
  let rt: RealtimeServer;
  before(async () => {
    rt = await startRealtime({ bindings: { VISITOR_LIMIT_SECRET: SECRET } });
  });
  after(() => rt.dispose());

  const ask = (client: unknown, secret = SECRET) => rt.post("/v1/limits/visitor", { key: client }, { authorization: `Bearer ${secret}` });

  it("counts every caller in one place, answers the 61st read of a client with its refusal, and never calls Postgres", async () => {
    const answers = await Promise.all(
      Array.from({ length: 61 }, async () => {
        const response = await ask(key(1));
        assert.equal(response.status, 200);
        return (await response.json()) as { verdict: string; retryAfterSeconds: number };
      }),
    );
    assert.equal(answers.filter(({ verdict }) => verdict === "ok").length, 60);
    const refused = answers.find(({ verdict }) => verdict === "client");
    assert.ok(refused && refused.retryAfterSeconds > 0 && refused.retryAfterSeconds <= 60);
    assert.equal(((await (await ask(key(2))).json()) as { verdict: string }).verdict, "ok");
    await rt.advance(60_000);
    assert.equal(((await (await ask(key(1))).json()) as { verdict: string }).verdict, "ok");
    assert.deepEqual(rt.calls, []);
  });

  it("needs the secret and a hashed key, so no address is ever sent or stored", async () => {
    assert.equal((await ask(key(3), "wrong")).status, 401);
    assert.equal((await rt.post("/v1/limits/visitor", { key: key(3) })).status, 401);
    for (const bad of [undefined, 7, "", "203.0.113.7", key(3).toUpperCase().replace(/0/g, "A"), `${key(3)}0`]) assert.equal((await ask(bad)).status, 400, String(bad));
  });

  it("answers 503 while VISITOR_LIMIT_SECRET is unset", async () => {
    const unset = await startRealtime();
    try {
      const response = await unset.post("/v1/limits/visitor", { key: key(1) }, { authorization: `Bearer ${SECRET}` });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "not_configured" });
    } finally {
      await unset.dispose();
    }
  });
});
