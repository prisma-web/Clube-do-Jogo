import { test } from "node:test";
import assert from "node:assert/strict";
import { discoverSteamCover } from "../src/storefront.ts";

test("storefront cover uses a Wikidata-verified Steam ID without title search", async () => {
  const calls: string[] = [];
  const candidate = await discoverSteamCover(
    { id: "Q1", title: "Example Game" },
    async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("wikidata.org"))
        return new Response(
          JSON.stringify({
            entities: {
              Q1: {
                claims: {
                  P1733: [
                    {
                      rank: "normal",
                      mainsnak: { datavalue: { value: "123" } },
                    },
                  ],
                },
              },
            },
          }),
        );
      assert.equal(init?.method, "HEAD");
      return new Response(null, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    },
  );
  assert.equal(candidate?.externalId, "123");
  assert.equal(candidate?.rights, "unresolved");
  assert.equal(
    calls.some((url) => url.includes("Example%20Game")),
    false,
  );
});

test("storefront cover returns null without a verified app ID", async () => {
  const candidate = await discoverSteamCover(
    { id: "Q1", title: "Example" },
    async () =>
      new Response(JSON.stringify({ entities: { Q1: { claims: {} } } })),
  );
  assert.equal(candidate, null);
});
