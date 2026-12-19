import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { typecheckResponses } from "../contract/typecheck.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-contract-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
let folder = 0;
const check = (cases) => typecheckResponses(join(scratch, String(folder++)), cases);

const preview = { club: { name: "Clube" }, sender: "Dona", memberCount: 1 };
const good = [
  { name: "preview", key: "invitePreview", status: 200, body: preview },
  { name: "previewGone", key: "invitePreview", status: 404, body: { error: "Convite expirado ou revogado." } },
  { name: "health", key: "health", status: 200, body: { status: "ok", catalogConfigured: true, billingEnabled: false } },
];

test("responses that match their contract entries pass", () => {
  const result = check(good);
  assert.equal(result.ok, true, result.output);
  assert.deepEqual(result.failing, []);
});

test("an extra field, a wrong type, a missing field or an undeclared error status fails", () => {
  const bad = [
    { name: "extra", key: "invitePreview", status: 200, body: { ...preview, token: "leak" } },
    { name: "wrongType", key: "invitePreview", status: 200, body: { ...preview, memberCount: "1" } },
    { name: "missing", key: "health", status: 200, body: { status: "ok", catalogConfigured: true } },
    { name: "literal", key: "healthReady", status: 200, body: { status: "fine" } },
    { name: "status", key: "invitePreview", status: 418, body: { error: "teapot" } },
    { name: "errorShape", key: "invitePreview", status: 404, body: { message: "gone" } },
  ];
  const result = check([...good, ...bad]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.failing, bad.map((wrong) => wrong.name), result.output);
});
