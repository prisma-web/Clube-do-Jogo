import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaPurger } from "../../../apps/catalog-worker/src/purge-media.ts";
test("media removal requires an explicit CDN policy and confirms authenticated invalidation", async () => {
  assert.throws(() => mediaPurger({}), /explicit/);
  assert.throws(
    () =>
      mediaPurger({
        CATALOG_CDN_MODE: "webhook",
        CATALOG_CDN_PURGE_URL: "http://example.invalid",
        CATALOG_CDN_PURGE_TOKEN: "fixture",
      }),
    /HTTPS/,
  );
  await mediaPurger({ CATALOG_CDN_MODE: "none" })(
    "https://media.example.invalid/game.png",
  );
  const realFetch = globalThis.fetch;
  let status = 503;
  globalThis.fetch = async (_input, init) => {
    assert.equal(init?.redirect, "error");
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer fixture",
    );
    assert.deepEqual(JSON.parse(String(init?.body)), {
      urls: ["https://media.example.invalid/game.png"],
    });
    return new Response(null, { status });
  };
  try {
    const purge = mediaPurger({
      CATALOG_CDN_MODE: "webhook",
      CATALOG_CDN_PURGE_URL: "https://purge.example.invalid",
      CATALOG_CDN_PURGE_TOKEN: "fixture",
    });
    await assert.rejects(
      purge("https://media.example.invalid/game.png"),
      /retry takedown/,
    );
    status = 204;
    await purge("https://media.example.invalid/game.png");
  } finally {
    globalThis.fetch = realFetch;
  }
});
