import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyStripeSignature } from "../../../apps/web/src/lib/billing.ts";
import { safeNext } from "../../../apps/web/src/lib/redirects.ts";
import { validateSiteUrl } from "../../../apps/web/src/lib/site-url.ts";
test("canonical site origins reject production localhost and malformed configuration", () => {
  assert.equal(
    validateSiteUrl("https://club.example/", true),
    "https://club.example",
  );
  assert.equal(
    validateSiteUrl("http://127.0.0.1:43122"),
    "http://127.0.0.1:43122",
  );
  for (const origin of [
    "http://club.example",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user:pass@club.example",
    "https://club.example/callback",
    "https://club.example?next=x",
  ])
    assert.throws(() => validateSiteUrl(origin, true));
});
test("signed webhooks accept exact bytes, reject tampering, replay and invalid digests", () => {
  const body = '{"id":"evt_local"}';
  const now = Date.now();
  const t = Math.floor(now / 1000);
  const digest = createHmac("sha256", "test-secret")
    .update(`${t}.${body}`)
    .digest("hex");
  const header = `t=${t},v1=${digest}`;
  assert.equal(verifyStripeSignature(body, header, "test-secret", now), true);
  assert.equal(
    verifyStripeSignature(body + " ", header, "test-secret", now),
    false,
  );
  assert.equal(
    verifyStripeSignature(body, header, "test-secret", now + 301000),
    false,
  );
  assert.equal(
    verifyStripeSignature(body, `t=${t},v1=nope`, "test-secret", now),
    false,
  );
});
test("login return URLs retain invitation while rejecting open redirects", () => {
  assert.equal(safeNext("/convite/abc?x=1"), "/convite/abc?x=1");
  for (const path of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "/\nheader",
  ])
    assert.equal(safeNext(path), "/clubes");
});
