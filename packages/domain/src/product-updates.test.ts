import assert from "node:assert/strict";
import test from "node:test";
import { currentProductUpdate, productUpdateStorageKey } from "./product-updates";

test("productUpdateStorageKey scopes the key by update id", () => {
  assert.equal(productUpdateStorageKey("v1.1"), "clube-do-jogo:product-update:v1.1:completed");
  assert.equal(productUpdateStorageKey("v2.0"), "clube-do-jogo:product-update:v2.0:completed");
});

test("currentProductUpdate has an id, a version and at least one step", () => {
  assert.match(currentProductUpdate.id, /^v\d/);
  assert.ok(currentProductUpdate.version.length > 0);
  assert.ok(currentProductUpdate.steps.length > 0);
  for (const step of currentProductUpdate.steps) {
    assert.ok(step.title.length > 0);
    assert.ok(step.body.length > 0);
  }
});
