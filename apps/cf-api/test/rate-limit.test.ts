import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { build } from "esbuild";
import { Hono } from "hono";
import { Miniflare } from "miniflare";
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

  it("counts every spelling of every address in an IPv6 /64 as the same caller", async () => {
    const invite = server();
    const sameNetwork = ["2001:db8::1", "2001:DB8::2", "2001:0db8:0000:0000:ffff::3", "2001:db8:0:0:1:2:3:4", "2001:db8:0:0::"];
    for (const ip of [...sameNetwork, ...sameNetwork]) assert.equal((await invite(ip)).status, 204, ip);
    for (const ip of sameNetwork) assert.equal((await invite(ip)).status, 429, ip);
    for (const ip of ["2001:db8:0:1::1", "2001:db8:1::1", "::1", "fe80::1"]) assert.equal((await invite(ip)).status, 204, ip);
  });

  it("keeps IPv4 callers apart when they arrive as IPv4-mapped IPv6", async () => {
    const invite = server();
    for (let i = 0; i < 10; i += 1) await invite("198.51.100.1");
    assert.equal((await invite("::ffff:198.51.100.1")).status, 429);
    assert.equal((await invite("::ffff:198.51.100.2")).status, 204);
  });
});

describe("RateLimitDO on workerd", () => {
  const PERIOD = 4_000;
  type Stored = { entries: number; alarm: number | null };
  let mf: Miniflare;

  before(async () => {
    const { outputFiles } = await build({
      stdin: {
        resolveDir: new URL(".", import.meta.url).pathname,
        contents: `
          import { RateLimitDO } from "../src/durable-objects/rate-limit-do";
          import { BUCKETS } from "../src/durable-objects/sliding-window";
          BUCKETS.checkout.periodMs = ${PERIOD};
          export class Probe extends RateLimitDO {
            async stored() { return { entries: [...this.ctx.storage.kv.list()].length, alarm: await this.ctx.storage.getAlarm() }; }
            ringNow() { return this.alarm(); }
          }
          export default {
            async fetch(request, env) {
              const [, name, action] = new URL(request.url).pathname.split("/");
              const probe = env.PROBE.getByName(name);
              return Response.json((await (action === "hit" ? probe.hit("checkout") : probe[action]())) ?? null);
            },
          };`,
      },
      bundle: true,
      format: "esm",
      platform: "neutral",
      target: "es2023",
      write: false,
      external: ["cloudflare:workers"],
    });
    mf = new Miniflare({
      workers: [
        {
          config: {
            name: "probe",
            compatibilityDate: "2026-12-01",
            manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: outputFiles[0].text } } },
            env: { PROBE: { type: "durable-object", worker: "probe", exportName: "Probe" } },
            exports: { Probe: { type: "durable-object", storage: "sqlite" } },
          },
        },
      ],
    });
    await mf.ready;
  });
  after(() => mf.dispose());

  const call = async <T>(name: string, action: "hit" | "stored" | "ringNow") => (await (await mf.dispatchFetch(`https://probe.test/${name}/${action}`)).json()) as T;
  const hit = (name: string) => call<{ allowed: boolean }>(name, "hit");
  const stored = (name: string) => call<Stored>(name, "stored");
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function emptied(name: string) {
    for (let i = 0; i < 400; i += 1) {
      if ((await stored(name)).entries === 0) return;
      await pause(50);
    }
    throw new Error("the object kept its storage");
  }

  it("deletes everything it stored once its window is empty, and counts again after that", async () => {
    for (let i = 0; i < 5; i += 1) assert.equal((await hit("idle")).allowed, true);
    assert.equal((await hit("idle")).allowed, false);
    assert.ok((await stored("idle")).entries > 0);
    await emptied("idle");
    assert.deepEqual(await stored("idle"), { entries: 0, alarm: null });
    for (let i = 0; i < 5; i += 1) assert.equal((await hit("idle")).allowed, true);
    assert.equal((await hit("idle")).allowed, false);
  });

  it("keeps the hits still in the window when an alarm comes early, and cleans up later", async () => {
    for (let i = 0; i < 5; i += 1) await hit("busy");
    await call("busy", "ringNow");
    assert.equal((await hit("busy")).allowed, false);
    await emptied("busy");
  });
});
