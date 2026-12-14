import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Env } from "../src/env";
import { API, startCatalogWorker } from "./catalog-worker";
import { createHarness } from "./harness";

const CATALOG_ORIGIN = "https://catalog.test";
const ANON_LIMIT = 5;
const GAME = "0f6a3c1e-8b2d-4c5e-9a7f-1b2c3d4e5f60";

type Upstream = { url: URL; headers: Headers };
type Reply = (call: Upstream) => Response;

const publicJson = (body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { headers: { "cache-control": "public, s-maxage=120, stale-while-revalidate=600", ...headers } });

function startWorker() {
  const calls: Upstream[] = [];
  const state: { reply: Reply } = { reply: () => publicJson({ items: [] }) };
  const mf = startCatalogWorker(
    (request) => {
      const call = { url: new URL(request.url), headers: new Headers(request.headers) };
      calls.push(call);
      return state.reply(call);
    },
    { catalogOrigin: CATALOG_ORIGIN, anonLimit: ANON_LIMIT },
  );
  return { mf, calls, state };
}

describe("catalog edge cache", () => {
  let worker: ReturnType<typeof startWorker>;
  let ip = 0;
  let client = "";

  const get = async (path: string, headers: Record<string, string> = {}) => {
    const response = await worker.mf.dispatchFetch(`${API}${path}`, { headers: { "cf-connecting-ip": client, ...headers } });
    return { response, status: response.status, cache: response.headers.get("x-catalog-cache"), body: await response.text() };
  };

  before(async () => {
    worker = startWorker();
    await worker.mf.ready;
  });
  after(async () => {
    await worker.mf.dispose();
  });
  beforeEach(() => {
    worker.calls.length = 0;
    worker.state.reply = () => publicJson({ items: [] });
    ip += 1;
    client = `203.0.113.${ip}`;
  });

  it("answers the first read from the origin and the next one from the edge cache", async () => {
    worker.state.reply = () => publicJson({ items: [{ game: { id: GAME, title: "Hades" } }], hasMore: false });
    const first = await get("/v1/catalog/discover?source=rated");
    assert.equal(first.status, 200);
    assert.equal(first.cache, "MISS");
    assert.equal(first.response.headers.get("cache-control"), "public, s-maxage=300, stale-while-revalidate=600");
    const second = await get("/v1/catalog/discover?source=rated");
    assert.equal(second.status, 200);
    assert.equal(second.cache, "HIT");
    assert.equal(second.body, first.body);
    assert.deepEqual(JSON.parse(second.body), { items: [{ game: { id: GAME, title: "Hades" } }], hasMore: false });
    assert.equal(worker.calls.length, 1);
    assert.equal(worker.calls[0].url.toString(), `${CATALOG_ORIGIN}/api/discover?anonymous=1&source=rated`);
  });

  it("keys the cache on the allowlisted parameters only, sorted, and forwards nothing else", async () => {
    const first = await get("/v1/catalog/discover?year=2020&q=%20zelda%20&limit=24&offset=0&club_id=x&month=2026-12&anonymous=1&utm_source=ad&genre=0&platform=abc");
    assert.equal(first.cache, "MISS");
    assert.equal(worker.calls[0].url.toString(), `${CATALOG_ORIGIN}/api/discover?anonymous=1&q=zelda&source=popular&year=2020`);
    const reordered = await get("/v1/catalog/discover?source=popular&q=zelda&year=2020&_=123");
    assert.equal(reordered.cache, "HIT");
    const paged = await get("/v1/catalog/discover?q=zelda&year=2020&offset=24&limit=12&genre=12&platform=6");
    assert.equal(paged.cache, "MISS");
    assert.equal(worker.calls[1].url.toString(), `${CATALOG_ORIGIN}/api/discover?anonymous=1&genre=12&limit=12&offset=24&platform=6&q=zelda&source=popular&year=2020`);
    assert.equal(worker.calls.length, 2);
  });

  it("forwards the public search route with a normalized query", async () => {
    worker.state.reply = () => publicJson([{ id: GAME, title: "Hades" }]);
    assert.equal((await get("/v1/catalog/search?q=%20%20hades%20%20%20ii%20&lang=pt")).cache, "MISS");
    assert.equal((await get("/v1/catalog/search?q=hades+ii")).cache, "HIT");
    assert.equal(worker.calls.length, 1);
    assert.equal(worker.calls[0].url.toString(), `${CATALOG_ORIGIN}/api/search?anonymous=1&q=hades+ii`);
  });

  it("caches a single game for 15 minutes under its lowercase id", async () => {
    worker.state.reply = () => publicJson({ id: GAME, title: "Hades" });
    const first = await get(`/v1/catalog/games/${GAME.toUpperCase()}?fresh=1`);
    assert.equal(first.cache, "MISS");
    assert.equal(first.response.headers.get("cache-control"), "public, s-maxage=900, stale-while-revalidate=1800");
    assert.equal(worker.calls[0].url.toString(), `${CATALOG_ORIGIN}/api/catalog/games/${GAME}?anonymous=1`);
    assert.equal((await get(`/v1/catalog/games/${GAME}`)).cache, "HIT");
    assert.equal(worker.calls.length, 1);
  });

  it("never forwards credentials or client headers, and serves credentialed readers the anonymous entry", async () => {
    const credentialed = await get("/v1/catalog/discover?source=recent", {
      authorization: "Bearer member-token",
      cookie: "__Host-refresh_token=secret; sb-access-token=secret",
      "x-forwarded-for": "198.51.100.7",
      "x-forwarded-host": "evil.test",
      "x-real-ip": "198.51.100.7",
      "accept-language": "pt-BR",
      "user-agent": "member-browser",
    });
    assert.equal(credentialed.cache, "MISS");
    const forwarded = worker.calls[0].headers;
    for (const name of ["authorization", "cookie", "x-forwarded-for", "x-forwarded-host", "x-real-ip", "accept-language"]) {
      assert.equal(forwarded.get(name), null, name);
    }
    assert.notEqual(forwarded.get("user-agent"), "member-browser");
    assert.equal(forwarded.get("accept"), "application/json");
    const anonymous = await get("/v1/catalog/discover?source=recent");
    assert.equal(anonymous.cache, "HIT");
    assert.equal(worker.calls.length, 1);
  });

  const uncacheable: Array<[string, Reply, number]> = [
    ["Set-Cookie", () => publicJson({ items: [] }, { "set-cookie": "sb-access-token=leak; Path=/" }), 200],
    ["Cache-Control: private", () => Response.json({ items: [] }, { headers: { "cache-control": "private, no-store" } }), 200],
    ["Cache-Control: no-store", () => Response.json({ items: [] }, { headers: { "cache-control": "public, no-store" } }), 200],
    ["Cache-Control: no-cache", () => Response.json({ items: [] }, { headers: { "cache-control": "public, no-cache" } }), 200],
    ["no Cache-Control", () => Response.json({ items: [] }), 200],
    ["Vary: Cookie", () => publicJson({ items: [] }, { vary: "Accept-Encoding, Cookie" }), 200],
    ["a 404", () => Response.json({ error: "Jogo inválido." }, { status: 404, headers: { "cache-control": "public, s-maxage=60" } }), 404],
    ["a 503", () => Response.json({ error: "indisponível" }, { status: 503, headers: { "cache-control": "public, s-maxage=60" } }), 503],
  ];
  for (const [label, reply, status] of uncacheable) {
    it(`bypasses the cache for ${label}`, async () => {
      worker.state.reply = reply;
      const path = `/v1/catalog/discover?source=anticipated&q=${encodeURIComponent(label)}`;
      for (let round = 0; round < 2; round += 1) {
        const result = await get(path);
        assert.equal(result.status, status);
        assert.equal(result.cache, "BYPASS");
        assert.equal(result.response.headers.get("cache-control"), "private, no-store");
        assert.equal(result.response.headers.get("set-cookie"), null);
      }
      assert.equal(worker.calls.length, 2);
    });
  }

  it("answers 502 without following a redirect or relaying a page that is not JSON", async () => {
    worker.state.reply = () => new Response(null, { status: 302, headers: { location: "https://elsewhere.test/api/discover" } });
    assert.equal((await get("/v1/catalog/discover?q=redirect")).status, 502);
    worker.state.reply = () => new Response("<html>login</html>", { headers: { "content-type": "text/html", "cache-control": "public, s-maxage=60" } });
    const html = await get("/v1/catalog/discover?q=html");
    assert.equal(html.status, 502);
    assert.equal(html.cache, "BYPASS");
    assert.doesNotMatch(html.body, /login/);
    assert.deepEqual(worker.calls.map((call) => call.url.host), ["catalog.test", "catalog.test"]);
  });

  it("refuses member-only discover sources, bad ids and short searches without calling the origin", async () => {
    for (const path of [
      "/v1/catalog/discover?source=friends&club_id=11111111-1111-4111-8111-111111111111",
      "/v1/catalog/discover?source=ranking",
      "/v1/catalog/discover?offset=1.5",
      `/v1/catalog/discover?q=${"x".repeat(121)}`,
      "/v1/catalog/search?q=a",
      "/v1/catalog/search",
      "/v1/catalog/games/not-a-game",
      "/v1/catalog/games/..%2F..%2Fapi%2Faccount",
    ]) {
      client = `198.18.0.${path.length}`;
      const result = await get(path);
      assert.ok(result.status === 400 || result.status === 404, `${path} answered ${result.status}`);
      assert.notEqual(result.cache, "HIT");
    }
    assert.equal(worker.calls.length, 0);
  });

  it("limits each client address with ANON_LIMITER, cache hits included", async () => {
    for (let n = 0; n < ANON_LIMIT; n += 1) assert.equal((await get("/v1/catalog/discover?q=limited")).status, 200);
    const limited = await get("/v1/catalog/discover?q=limited");
    assert.equal(limited.status, 429);
    assert.equal(limited.response.headers.get("retry-after"), "60");
    assert.equal(limited.cache, null);
    client = "203.0.113.250";
    assert.equal((await get("/v1/catalog/discover?q=limited")).cache, "HIT");
    assert.equal(worker.calls.length, 1);
  });

  it("exposes the cache verdict over CORS and preserves Retry-After for an origin 429", async () => {
    worker.state.reply = () =>
      Response.json(
        { error: "Muitas solicitações." },
        { status: 429, headers: { "retry-after": "60", "cache-control": "private, no-store" } },
      );
    const limited = await get("/v1/catalog/discover?q=upstream-429", { origin: "https://web.test" });
    assert.equal(limited.status, 429);
    assert.equal(limited.cache, "BYPASS");
    assert.equal(limited.response.headers.get("access-control-allow-origin"), "https://web.test");
    assert.match(limited.response.headers.get("access-control-expose-headers") ?? "", /\bx-catalog-cache\b/i);
    assert.equal(limited.response.headers.get("cache-control"), "private, no-store");
    assert.equal(limited.response.headers.get("retry-after"), "60");
  });
});

describe("catalog edge cache stream failures", () => {
  async function withCacheStub<T>(fn: () => Promise<T>): Promise<T> {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "caches");
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: { default: { match: async () => undefined, put: async () => undefined } },
    });
    try {
      return await fn();
    } finally {
      if (previous) Object.defineProperty(globalThis, "caches", previous);
      else delete (globalThis as Record<string, unknown>).caches;
    }
  }

  it("returns 502 BYPASS with private no-store when an upstream body times out mid-stream", async () => {
    await withCacheStub(async () => {
      const h = createHarness();
      (h.env as Env).CATALOG_ORIGIN = CATALOG_ORIGIN;
      h.outbound.respond = () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new DOMException("The operation timed out.", "TimeoutError"));
            },
          }),
          { status: 200, headers: { "content-type": "application/json", "cache-control": "public, s-maxage=120" } },
        );
      const response = await h.request("/v1/catalog/discover?q=abort", { headers: { "cf-connecting-ip": "203.0.113.10" } });
      assert.equal(response.status, 502);
      assert.equal(response.headers.get("x-catalog-cache"), "BYPASS");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await response.json(), { error: "catalog_unavailable" });
    });
  });

  it("cancels the body and returns 502 catalog_too_large when content-length exceeds the limit", async () => {
    await withCacheStub(async () => {
      const h = createHarness();
      (h.env as Env).CATALOG_ORIGIN = CATALOG_ORIGIN;
      let canceled = false;
      h.outbound.respond = () =>
        new Response(
          new ReadableStream({
            cancel() {
              canceled = true;
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "cache-control": "public, s-maxage=120",
              "content-length": String(3 * 1024 * 1024),
            },
          },
        );
      const response = await h.request("/v1/catalog/discover?q=huge", { headers: { "cf-connecting-ip": "203.0.113.11" } });
      assert.equal(response.status, 502);
      assert.equal(response.headers.get("x-catalog-cache"), "BYPASS");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await response.json(), { error: "catalog_too_large" });
      assert.equal(canceled, true);
    });
  });
});

describe("catalog edge cache origin", () => {
  for (const origin of [
    undefined,
    "",
    "http://catalog.test",
    "https://127.0.0.1",
    "https://[::1]",
    "https://localhost",
    "https://catalog.internal",
    "https://catalog.local",
    "https://catalog.test:8443",
    "https://user:pass@catalog.test",
    "https://catalog.test/api",
    "https://catalog.test/?x=1",
    "not a url",
  ]) {
    it(`answers 503 without any outbound request when CATALOG_ORIGIN is ${JSON.stringify(origin)}`, async () => {
      const h = createHarness();
      (h.env as Env).CATALOG_ORIGIN = origin;
      for (const path of ["/v1/catalog/discover", "/v1/catalog/search?q=hades", `/v1/catalog/games/${GAME}`]) {
        const response = await h.request(path, { headers: { "cf-connecting-ip": "203.0.113.9" } });
        assert.equal(response.status, 503, path);
        assert.equal(response.headers.get("x-catalog-cache"), "BYPASS");
        assert.deepEqual(await response.json(), { error: "catalog_unavailable" });
      }
      assert.equal(h.outbound.calls.length, 0);
    });
  }
});
