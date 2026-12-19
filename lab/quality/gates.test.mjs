import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPECTED_STEPS, GATES, audit, latencyStats } from "../audit/gates.mjs";
import { HEAD, context, finished, goodEvidence, latency, png, suiteLog } from "./fixture.mjs";

function failed(files, ctx = context()) {
  return audit(files, ctx).results.filter((result) => result.status !== "pass").map((result) => result.gate);
}

function edit(path, change) {
  const files = goodEvidence();
  files[path] = change(files[path]);
  return files;
}

function editJson(path, change) {
  return edit(path, (text) => {
    const value = JSON.parse(text);
    change(value);
    return JSON.stringify(value);
  });
}

function without(path) {
  const files = goodEvidence();
  delete files[path];
  return files;
}

test("good evidence passes every gate while the run is pending", () => {
  const output = audit(goodEvidence(), context());
  assert.equal(output.status, "pass", JSON.stringify(output.results));
  assert.deepEqual(output.results.map((result) => result.gate), GATES);
});

test("finished good evidence passes every gate", () => {
  assert.deepEqual(failed(finished(goodEvidence()), context({ pending: false })), []);
});

test("revisions: another commit, local changes, a second repository or no file", () => {
  assert.deepEqual(failed(goodEvidence(), context({ head: "f".repeat(40) })), ["revisions"]);
  assert.deepEqual(failed(goodEvidence(), context({ porcelain: " M lab/verify.sh\n" })), ["revisions"]);
  assert.deepEqual(failed(edit("revisions.txt", (text) => text + `apps/x ${HEAD}\n`)), ["revisions"]);
  assert.deepEqual(failed(without("revisions.txt")), ["revisions", "flow"]);
});

test("steps: removed, failed, skipped, reordered or repeated steps", () => {
  const lines = () => EXPECTED_STEPS.map((label) => `PASS ${label}`);
  const variants = [
    lines().filter((line) => line !== "PASS contract"),
    lines().map((line) => (line === "PASS flow" ? "FAIL flow" : line)),
    lines().map((line) => (line === "PASS state" ? "SKIP state" : line)),
    [lines()[1], lines()[0], ...lines().slice(2)],
    [...lines(), "PASS state"],
    [],
  ];
  for (const variant of variants)
    assert.deepEqual(failed(edit("steps.txt", () => variant.join("\n") + "\n")), ["steps"], variant.join(","));
});

test("tests: lowered, failing, cancelled, missing or doubled suite output", () => {
  assert.deepEqual(failed(edit("test-domain.log", () => suiteLog({ tests: 9, pass: 8 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-domain.log", () => suiteLog({ tests: 10, pass: 8, skipped: 2 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-data.log", () => suiteLog({ tests: 11, pass: 9, fail: 1 }))), ["tests"]);
  assert.deepEqual(failed(edit("test.log", (text) => text.replace("ℹ cancelled 0", "ℹ cancelled 1"))), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", () => "no summary here\n")), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", (text) => text + text)), ["tests"]);
  assert.deepEqual(failed(without("test-media-cli.log")), ["tests"]);
  assert.deepEqual(failed(edit("test-lint.log", () => suiteLog({ tests: 12, pass: 9, skipped: 1 }))), ["tests"]);
});

test("latencyStats recomputes from raw samples", () => {
  assert.deepEqual(latencyStats([4, 1, 3, 2]), { min: 1, median: 2.5, p95: 4, max: 4, mean: 2.5 });
  assert.equal(latencyStats(Array.from({ length: 20 }, (_, i) => i + 1)).p95, 19);
});

test("measurements: edited sample, edited summary, wrong count, unit or warm-up", () => {
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.samples[3] += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.stats.median -= 0.5))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => value.samples.pop())), ["measurements"]);
  assert.deepEqual(failed(edit("latency.json", () => latency(Array.from({ length: 19 }, () => 5)))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.unit = "s"))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.warmup = 0))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.throttled = true))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.loadAverage)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.target = "production"))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.samples[0] = -1))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.samples[2] -= 100))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => value.samples.pop())), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.warmup = 0))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.target = "a phone"))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.apk.sha256 = "b".repeat(64)))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.thermalStatus.after = 2))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.thermalStatus)), ["measurements"]);
  assert.deepEqual(failed(without("android/startup.json")), ["measurements"]);
});

test("flow: swapped code or token, other club, missing or extra membership, stale data, other instance", () => {
  const cases = [
    editJson("flow/hop1.json", (value) => (value.invite.code = "ZZZZ-ZZZZ")),
    editJson("flow/hop1.json", (value) => (value.invite.token = "B".repeat(43))),
    editJson("flow/hop1.json", (value) => (value.club.slug = "outro-clube")),
    editJson("flow/hop1.json", (value) => (value.runId = "otherrun01")),
    editJson("flow/hop2.json", (value) => (value.body.club.name = "Outro clube")),
    editJson("flow/hop2.json", (value) => (value.status = 404)),
    editJson("flow/hop3.json", (value) => (value.code = "ABCD-EFGJ")),
    editJson("flow/hop3.json", (value) => (value.expectedClubName = "Outro")),
    editJson("flow/hop3.json", (value) => (value.account.id = "44444444-4444-4444-8444-444444444444")),
    editJson("flow/state.json", (value) => value.memberships.pop()),
    editJson("flow/state.json", (value) => value.memberships.push({ ...value.memberships[1] })),
    editJson("flow/state.json", (value) => (value.memberships[1].status = "removed")),
    editJson("flow/state.json", (value) => (value.memberships[1].joined_at = "2026-12-18T00:00:00.000Z")),
    editJson("flow/state.json", (value) => (value.club.created_at = "2026-12-18T00:00:00.000Z")),
    editJson("flow/state.json", (value) => (value.club.created_by = value.memberships[1].user_id)),
    editJson("flow/state.json", (value) => (value.invites[0].uses = 2)),
    editJson("flow/state.json", (value) => (value.invites[0].club_id = "55555555-5555-4555-8555-555555555555")),
    editJson("flow/state.json", (value) => (value.container = "supabase_db_clube-public-auth-local")),
    editJson("flow/hop3.json", (value) => (value.surface = "web")),
    editJson("flow/hop3.json", (value) => (value.confirmation = "Você já participa de Clube Lab x")),
    editJson("flow/hop3.json", (value) => (value.apk.sha256 = "b".repeat(64))),
    editJson("flow/hop3.json", (value) => (value.device.serial = "emulator-5554")),
    editJson("android/device.json", (value) => (value.apk.sha256 = "b".repeat(64))),
    editJson("android/device.json", (value) => (value.reversedPorts = [])),
    without("android/device.json"),
    editJson("flow/hop4.json", (value) => (value.surface = "web")),
    edit("flow/hop4.log", (text) => text.replace('"Clube Lab x" is visible... COMPLETED', '"Clube Lab x" is visible... FAILED')),
    edit("flow/hop4.log", (text) => text.replace('"Clube Lab x" is visible', '"Outro clube" is visible')),
    edit("flow/hop4.log", (text) => text.replace('"Clube Lab x" is visible', '"${CLUB_NAME}" is visible')),
    edit("flow/hop4.log", (text) => text.replace("maestro exit 0", "maestro exit 1")),
    without("flow/hop4.log"),
    editJson("flow/hop4.json", (value) => (value.account.id = "44444444-4444-4444-8444-444444444444")),
    editJson("flow/hop4.json", (value) => (value.expectedClubName = "Outro")),
    editJson("flow/hop4.json", (value) => (value.build.bundleSha256 = "e".repeat(64))),
    editJson("flow/hop4.json", (value) => (value.device.udid = "00000000-0000-0000-0000-000000000002")),
    editJson("ios/build.json", (value) => (value.revision = "f".repeat(40))),
    editJson("ios/build.json", (value) => (value.host = "another-mac")),
    editJson("ios/device.json", (value) => (value.forwardedPorts = [])),
    without("ios/build.json"),
    without("flow/hop4.json"),
    without("flow/state.json"),
    edit("flow/hop2.json", () => "{not json"),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["flow"], `case ${index}`));
});

test("contract: failed type check, recorded problem, other requests, edited or missing response", () => {
  const cases = [
    editJson("contract/summary.json", (value) => (value.typecheck = false)),
    editJson("contract/summary.json", (value) => value.problems.push("preview names another club")),
    editJson("contract/summary.json", (value) => value.cases.pop()),
    editJson("contract/summary.json", (value) => (value.cases[4].status = 404)),
    editJson("contract/05-invitePreview.json", (value) => (value.body.memberCount = "1")),
    editJson("contract/05-invitePreview.json", (value) => (value.status = 404)),
    edit("contract/typecheck/check.ts", () => "export {};\n"),
    without("contract/07-inviteAccept.json"),
    without("contract/summary.json"),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["contract"], `case ${index}`));
});

test("flow and measurements: an APK built from another revision or not recorded", () => {
  assert.deepEqual(failed(editJson("android/build.json", (value) => (value.revision = "f".repeat(40)))), ["flow"]);
  assert.deepEqual(failed(editJson("android/build.json", (value) => (value.apk.sha256 = "b".repeat(64)))), ["measurements", "flow"]);
  assert.deepEqual(failed(without("android/build.json")), ["measurements", "flow"]);
});

test("services: a Worker with other routes, another key, a leaked private key or left running; a catalog that failed, is empty or elsewhere", () => {
  const cases = [
    editJson("worker/summary.json", (value) => (value.cases[3].status = 200)),
    editJson("worker/summary.json", (value) => value.cases.pop()),
    editJson("worker/summary.json", (value) => (value.cases[0].body = { ok: false })),
    editJson("worker/summary.json", (value) => (value.cases[1].body.keys[0].x = "z".repeat(43))),
    editJson("worker/summary.json", (value) => (value.cases[1].body.keys[0].d = "private")),
    editJson("worker/summary.json", (value) => (value.cases[2].body.methods = ["google", "email_code"])),
    editJson("worker/summary.json", (value) => (value.stopped = false)),
    editJson("worker/summary.json", (value) => value.problems.push("port still held")),
    editJson("catalog/summary.json", (value) => (value.commands[2].exit = 1)),
    editJson("catalog/summary.json", (value) => value.commands.pop()),
    editJson("catalog/summary.json", (value) => (value.published = 0)),
    editJson("catalog/summary.json", (value) => (value.container = "clube-public-local-database-1")),
    editJson("catalog/summary.json", (value) => value.leftoverDatabases.push("catalog_worker_test_1")),
    without("worker/summary.json"),
    without("catalog/summary.json"),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["services"], `case ${index}`));
});

test("artifacts: truncated, blank, tiny, missing, duplicated or not a PNG", () => {
  const blank = png(400, 300, () => [255, 255, 255]);
  const cases = [
    edit("flow/hop3.png", (data) => data.subarray(0, Math.floor(data.length / 2))),
    edit("flow/hop1.png", () => blank),
    edit("flow/hop1.png", () => png(20, 10)),
    edit("flow/hop1.png", () => Buffer.from("not a png")),
    edit("flow/hop1.png", (data) => {
      const copy = Buffer.from(data);
      copy[40] ^= 0xff;
      return copy;
    }),
    without("flow/hop3.png"),
    { ...goodEvidence(), "flow/extra/hop1.png": png(400, 300) },
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["artifacts"], `case ${index}`));
});

test("verdict: PASS too early, PASS with a failed audit or report, unknown verdict", () => {
  const done = () => finished(goodEvidence());
  assert.deepEqual(failed({ ...goodEvidence(), "verdict.txt": "PASS\n" }), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "report.md": "# Lab run\n\nOverall: FAIL\n" }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "report.md": "" }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(
    failed({ ...done(), "quality.json": JSON.stringify({ status: "fail", results: [] }) }, context({ pending: false })),
    ["verdict"],
  );
  assert.deepEqual(failed({ ...done(), "verdict.txt": "FAIL\n" }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "verdict.txt": "MAYBE\n" }, context({ pending: false })), ["verdict"]);
  const partial = JSON.parse(done()["quality.json"]);
  partial.results = partial.results.filter((result) => result.gate !== "flow");
  assert.deepEqual(failed({ ...done(), "quality.json": JSON.stringify(partial) }, context({ pending: false })), ["verdict"]);
});
