import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTitle,
  priority,
  canTransition,
  validateCandidate,
} from "../src/index.ts";
test("identity normalizes accents without merging numbered editions", () => {
  assert.equal(normalizeTitle("Pokémon — Red"), "pokemon red");
  assert.notEqual(normalizeTitle("Portal"), normalizeTitle("Portal 2"));
});
test("demand raises priority and no direct publication from queue", () => {
  const base = { demand: 0, popularity: 20, incomplete: 1, manual: 0 };
  assert.ok(priority({ ...base, demand: 10 }) > priority(base));
  assert.equal(canTransition("queued", "published"), false);
  assert.equal(canTransition("reviewing", "manual_review"), true);
});
test("missing identity and evidence are rejected", () => {
  assert.deepEqual(validateCandidate({} as never, []), ["invalid_identity"]);
});
