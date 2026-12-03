import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryRequests } from "../src/discovery.ts";

test("discovery uses only approved MediaWiki and Openverse API hosts", () => {
  const requests = buildDiscoveryRequests("NieR: Automata");
  assert.deepEqual(
    requests.map((request) => new URL(request.url).hostname),
    [
      "www.wikidata.org",
      "en.wikipedia.org",
      "pt.wikipedia.org",
      "commons.wikimedia.org",
      "api.openverse.org",
    ],
  );
  assert.ok(requests.every((request) => request.url.startsWith("https://")));
  assert.ok(requests.every((request) => !/igdb|rawg/i.test(request.url)));
});

test("discovery rejects empty and oversized public identities", () => {
  assert.throws(() => buildDiscoveryRequests(" "), /invalid_title/);
  assert.throws(() => buildDiscoveryRequests("x".repeat(301)), /invalid_title/);
});
