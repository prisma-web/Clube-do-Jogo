import { test } from "node:test";
import assert from "node:assert/strict";
import { extendPremium, capabilities } from "../src/index.ts";
test("premium extends existing time and clamps month end", () => {
  const { end } = extendPremium(
    new Date("2026-01-31T12:00:00Z"),
    1,
    new Date("2026-01-01"),
  );
  assert.equal(end.toISOString(), "2026-02-28T12:00:00.000Z");
});
test("expired premium starts now; free settings never exceed entitlements", () => {
  assert.equal(
    extendPremium(
      new Date("2020-01-01"),
      1,
      new Date("2026-01-01"),
    ).start.toISOString(),
    "2026-01-01T00:00:00.000Z",
  );
  assert.equal(capabilities(false, 10).maxVotes, 3);
  assert.equal(capabilities(true, 10).maxMembers, 50);
});
