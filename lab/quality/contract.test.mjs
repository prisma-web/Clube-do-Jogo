import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseStepTable } from "../audit/table.mjs";
import { declaration, typecheckResponses } from "../contract/typecheck.mjs";
import { goodEvidence } from "./fixture.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-contract-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
let folder = 0;
const check = (cases) => typecheckResponses(join(scratch, String(folder++)), cases);

const preview = { club: { name: "Clube", slug: "clube" }, member_count: 1, members: [], inviter: null, expires_at: null, membership: null, requires_email: false };
const good = [
  { name: "preview", key: "invitePreview", status: 200, body: preview },
  { name: "previewGone", key: "invitePreview", status: 410, body: { error: "Este convite expirou. Peça um novo." } },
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
    { name: "wrongType", key: "invitePreview", status: 200, body: { ...preview, member_count: "1" } },
    { name: "missing", key: "health", status: 200, body: { status: "ok", catalogConfigured: true } },
    { name: "literal", key: "healthReady", status: 200, body: { status: "fine" } },
    { name: "status", key: "invitePreview", status: 418, body: { error: "teapot" } },
    { name: "errorShape", key: "invitePreview", status: 404, body: { message: "gone" } },
  ];
  const result = check([...good, ...bad]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.failing, bad.map((wrong) => wrong.name), result.output);
});

function auditedGate(name, change) {
  const dir = join(scratch, name);
  const files = goodEvidence();
  change(files);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("../audit/audit.mjs", import.meta.url)), "--pending", dir], { encoding: "utf8" });
  return (gate) => JSON.parse(run.stdout).results.find((result) => result.gate === gate);
}

test("the audit command runs tsc again on the recorded bodies, whatever check.ts says", () => {
  assert.equal(auditedGate("recorded", () => {})("contract").status, "pass");
  const rewritten = auditedGate("rewritten", (files) => {
    const path = "contract/05-invitePreview.json";
    const item = JSON.parse(files[path]);
    const before = declaration(item);
    item.body = { completely: "broken", member_count: "not-a-number" };
    files[path] = JSON.stringify(item);
    files["contract/typecheck/check.ts"] = files["contract/typecheck/check.ts"].replace(before, declaration(item));
  });
  assert.equal(rewritten("contract").status, "fail");
  assert.match(rewritten("contract").reason, /tsc refuses the recorded response of invitePreview/);
  const hop2 = auditedGate("hop2", (files) => {
    const value = JSON.parse(files["flow/hop2.json"]);
    value.body.token = "leak";
    files["flow/hop2.json"] = JSON.stringify(value);
  });
  assert.match(hop2("flow").reason, /tsc refuses the recorded response of hop2/);
  assert.equal(hop2("contract").status, "pass");
});

test("the step table is read as labels and commands, and anything else in it is refused", () => {
  assert.deepEqual(parseStepTable("lab_steps=(\n  'one echo 1'\n  'two-b node x.mjs \"$EVIDENCE\"'\n)\nlab_report='x'\n"), [
    { label: "one", command: "echo 1" },
    { label: "two-b", command: 'node x.mjs "$EVIDENCE"' },
  ]);
  assert.throws(() => parseStepTable("lab_steps=(\n  'one echo 1'\n  $(extra)\n)\n"), /unreadable step/);
  assert.throws(() => parseStepTable("steps=()\n"), /no lab_steps list/);
});
