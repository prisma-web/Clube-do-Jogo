import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Hono } from "hono";
import { BUCKETS, take } from "../src/durable-objects/sliding-window";
import type { AppEnv, Env } from "../src/env";
import { clientIp, globalLimit } from "../src/middleware/rate-limit";

describe("sliding window", () => {
  it("allows five checkouts in any sixty seconds and says when the next one frees up", () => {
    let hits: number[] = [];
    const verdicts = [0, 10_000, 20_000, 30_000, 40_000, 50_000].map((at) => {
      const result = take(hits, BUCKETS.checkout, at);
      hits = result.hits;
      return [result.allowed, result.retryAfterSeconds];
    });
    assert.deepEqual(verdicts.at(-1), [false, 10]);
    assert.equal(verdicts.filter(([allowed]) => allowed).length, 5);
    assert.equal(take(hits, BUCKETS.checkout, 60_000).allowed, true);
  });
});

describe("globalLimit", () => {
  function server() {
    const objects = new Map<string, number[]>();
    const namespace = {
      getByName: (name: string) => ({
        hit: async (bucket: keyof typeof BUCKETS) => {
          const { hits, ...verdict } = take(objects.get(name) ?? [], BUCKETS[bucket], Date.now());
          objects.set(name, hits);
          return verdict;
        },
      }),
    };
    const app = new Hono<AppEnv>().post("/invite", globalLimit("invite", clientIp), (c) => c.body(null, 204));
    const env = { RATE_LIMIT_DO: namespace } as unknown as Env;
    return (ip: string) => app.request("/invite", { method: "POST", headers: { "cf-connecting-ip": ip } }, env);
  }

  it("holds each caller to ten invites a minute without touching other callers", async () => {
    const invite = server();
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await invite("198.51.100.1")).status);
    assert.deepEqual(statuses, [...Array(10).fill(204), 429]);
    assert.equal((await invite("198.51.100.2")).status, 204);
  });
});
