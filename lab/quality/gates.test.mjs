import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTRACT_CASES, EXPECTED_STEPS, GATES, audit, gateMeasurements, latencyStats } from "../audit/gates.mjs";
import { declaration } from "../contract/typecheck.mjs";
import { HEAD, REPORT, context, finished, goodEvidence, latency, png, stepLog, suiteLog } from "./fixture.mjs";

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

function checked(files) {
  const cases = CONTRACT_CASES.map((item, index) => JSON.parse(files[`contract/${String(index + 1).padStart(2, "0")}-${item.name}.json`]));
  return ["import x;", ...cases.map(declaration)].join("\n") + "\n";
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

test("steps: a log that is missing, empty or from another command, and timings that skip a step", () => {
  assert.deepEqual(failed(without("reset.log")), ["steps"]);
  assert.deepEqual(failed(edit("state.log", () => "")), ["steps"]);
  assert.deepEqual(failed(edit("state.log", () => "$ run state\n")), ["steps"]);
  assert.deepEqual(failed(edit("flow.log", () => stepLog("state"))), ["steps"]);
  assert.deepEqual(failed(edit("flow.log", () => "$ true\ndone\n")), ["steps"]);
  assert.deepEqual(failed(without("timings.txt")), ["steps"]);
  assert.deepEqual(failed(edit("timings.txt", (text) => text.replace("flow 1\n", ""))), ["steps"]);
  assert.deepEqual(failed(edit("timings.txt", (text) => text.replace(/total \d+\n/, ""))), ["steps"]);
  assert.deepEqual(failed(without("report.log")), ["steps"]);
  assert.deepEqual(failed(goodEvidence(), context({ steps: [] })), ["steps"]);
});

test("tests: lowered, failing, cancelled, missing or doubled suite output", () => {
  assert.deepEqual(failed(edit("test-domain.log", () => suiteLog({ label: "test-domain", tests: 9, pass: 8 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-domain.log", () => suiteLog({ label: "test-domain", tests: 10, pass: 8, skipped: 2 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-data.log", () => suiteLog({ label: "test-data", tests: 11, pass: 9, fail: 1 }))), ["tests"]);
  assert.deepEqual(failed(edit("test.log", (text) => text.replace("ℹ cancelled 0", "ℹ cancelled 1"))), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", () => stepLog("test-api", "no summary here"))), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", (text) => text + text)), ["tests"]);
  assert.deepEqual(failed(without("test-media-cli.log")), ["steps", "tests"]);
  assert.deepEqual(failed(edit("test-lint.log", () => suiteLog({ label: "test-lint", tests: 12, pass: 9, skipped: 1 }))), ["tests"]);
});

test("tests: the lab's own suite has a floor, and skipped or todo tests cannot grow past it", () => {
  assert.deepEqual(failed(edit("quality.log", () => suiteLog({ label: "quality", tests: 9, pass: 8 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", () => suiteLog({ label: "test-api", tests: 12, pass: 9, skipped: 3 }))), ["tests"]);
  assert.deepEqual(failed(edit("test-api.log", (text) => text.replace("ℹ pass 9", "ℹ pass 8").replace("ℹ todo 0", "ℹ todo 1"))), ["tests"]);
});

test("tests and steps: one suite's log copied over another's is refused", () => {
  assert.deepEqual(failed(edit("test-api.log", () => suiteLog({ label: "test-domain" }))), ["steps"]);
});

test("latencyStats recomputes from raw samples", () => {
  assert.deepEqual(latencyStats([4, 1, 3, 2]), { min: 1, p25: 1, median: 2.5, p95: 4, max: 4, mean: 2.5 });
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
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].thermalThrottle.after.package += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].thermalThrottle.after.core -= 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.batches[2].thermalThrottle)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.batches[2].discardedAttempts)), ["measurements"]);
  const throttledAttempt = { before: { core: 1, package: 1 }, after: { core: 1, package: 2 }, samples: Array(20).fill(40) };
  const withDiscarded = (attempts, logged = attempts.length, inLog = attempts) => {
    const files = editJson("latency.json", (value) => (value.batches[2].discardedAttempts = attempts));
    const lines = files["latency.log"].split("\n");
    lines.splice(1, 0, ...Array.from({ length: logged }, (_, i) => `Attempt ${i + 1} was throttled: ${JSON.stringify(inLog[i] ?? throttledAttempt)}`));
    files["latency.log"] = lines.join("\n");
    return files;
  };
  assert.deepEqual(failed(withDiscarded([throttledAttempt])), []);
  assert.deepEqual(failed(withDiscarded([throttledAttempt], 0)), ["measurements"]);
  for (const samples of [undefined, [], Array(19).fill(40), Array(20).fill(-1)]) assert.match(gateMeasurements(withDiscarded([{ ...throttledAttempt, samples }])).reason, /^latency: a discarded attempt does not record its samples$/);
  assert.deepEqual(failed(withDiscarded([], 1)), ["measurements"]);
  assert.deepEqual(failed(withDiscarded([throttledAttempt], 1, [{ ...throttledAttempt, before: { core: 1, package: 0 } }])), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].cooldown.waitedMs = 1e9))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[0].loadAverage.before = [9, 9, 9]))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.batches[2].loadAverage)), ["measurements"]);
  assert.deepEqual(failed(withDiscarded([{ ...throttledAttempt, before: {}, after: { core: "x" } }])), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].thermalThrottle.after.core += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.batches[2].cooldown)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].cooldown = { quietMs: 0, limitMs: 180000, intervalMs: 1000, waitedMs: 0 }))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].cooldown.waitedMs = 0))), ["measurements"]);
  assert.deepEqual(
    failed(
      edit("latency.log", (text) => text.replace('"package":90}}', '"package":91}}')),
    ),
    ["measurements"],
  );
  assert.deepEqual(failed(editJson("latency.json", (value) => value.batches[2].discardedAttempts.push({ ...throttledAttempt, after: throttledAttempt.before }))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[2].discardedAttempts = Array(5).fill(throttledAttempt)))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.batches)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => value.batches.pop())), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[1].samples[0] += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.batches[1].warmupSamples[0] += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.loadAverage)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.target = "production"))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.samples[0] = -1))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.samples[2] -= 100))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => value.samples.pop())), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.warmup = 0))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.target = "a phone"))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.apk.sha256 = "b".repeat(64)))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.batches[2].thermalThrottle.after.core += 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.batches[2].thermalThrottle)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.batches[2].discardedAttempts)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.batches[2].cooldown)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.batches)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => value.batches.pop())), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.batches[1].samples[0] += 1))), ["measurements"]);
  assert.deepEqual(failed(without("android/startup.json")), ["measurements"]);
});

function withThrottle(path, log, change) {
  const files = goodEvidence();
  const value = JSON.parse(files[path]);
  const guards = value.batches;
  change(guards.at(-1).thermalThrottle);
  files[path] = JSON.stringify(value);
  const rows = files[log].trimEnd().split("\n");
  rows[rows.length - 1] = JSON.stringify({ thermalThrottle: guards.map((guard) => guard.thermalThrottle) });
  files[log] = rows.join("\n");
  return gateMeasurements(files);
}

test("measurements: a throttle that the log and the record agree on is still refused", () => {
  for (const [path, log] of [["latency.json", "latency.log"], ["android/startup.json", "startup.log"]]) {
    assert.equal(withThrottle(path, log, () => {}).status, "pass");
    assert.match(withThrottle(path, log, ({ after }) => (after.core += 1)).reason, /the machine throttled during the measurement: core 40→41/);
    assert.match(withThrottle(path, log, ({ after }) => (after.package += 1)).reason, /the machine throttled during the measurement.*package 90→91/);
    assert.match(withThrottle(path, log, ({ after }) => (after.core -= 1)).reason, /counter went down/);
  }
});

test("measurements: another route, signed out, missing warm-up samples, other machine or measured before the run", () => {
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.route = "health"))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.signedIn = false))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => value.warmupSamples.pop())), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.warmupSamples)), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.cores = 4))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => (value.measuredAt = "2020-01-01T00:00:00.000Z"))), ["measurements"]);
  assert.deepEqual(failed(editJson("latency.json", (value) => delete value.measuredAt)), ["measurements"]);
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
    editJson("flow/hop2.json", (value) => (value.body.member_count = 2)),
    editJson("flow/hop2.json", (value) => (value.body.inviter = { name: "Dona", avatar_url: null })),
    editJson("flow/state.json", (value) => (value.queriedAt = "2026-12-19T10:00:30.000Z")),
    editJson("flow/state.json", (value) => delete value.queriedAt),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["flow"], `case ${index}`));
});

test("flow: a whole flow backdated to before the run started is refused", () => {
  const files = goodEvidence();
  for (const path of ["flow/hop1.json", "flow/state.json"]) files[path] = files[path].replaceAll("2026-12-19T", "2020-01-01T");
  assert.deepEqual(failed(files), ["flow"]);
});

test("flow and contract: a response that tsc refuses when the audit checks it again", () => {
  assert.deepEqual(failed(goodEvidence(), context({ typecheck: { ok: false, failing: ["hop2"] } })), ["flow"]);
  assert.deepEqual(failed(goodEvidence(), context({ typecheck: { ok: false, failing: ["invitePreview"] } })), ["contract"]);
  assert.deepEqual(failed(goodEvidence(), context({ typecheck: { ok: false, failing: [] } })), ["contract", "flow"]);
  assert.deepEqual(failed(goodEvidence(), context({ typecheck: { error: "contract/05-invitePreview.json is missing" } })), ["contract", "flow"]);
  assert.deepEqual(failed(goodEvidence(), context({ typecheck: undefined })), ["contract", "flow"]);
});

test("contract: failed type check, recorded problem, other requests, edited or missing response", () => {
  const cases = [
    editJson("contract/summary.json", (value) => (value.typecheck = false)),
    editJson("contract/summary.json", (value) => value.problems.push("preview names another club")),
    editJson("contract/summary.json", (value) => value.cases.pop()),
    editJson("contract/summary.json", (value) => (value.cases[4].status = 404)),
    editJson("contract/05-invitePreview.json", (value) => (value.body.member_count = "1")),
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

test("services: a Worker at another address or issuer, with another run's key or no log; a catalog that ran other commands or lost games", () => {
  const cases = [
    editJson("worker/summary.json", (value) => (value.origin = "https://clubedojogo-api.prismasoft.net")),
    editJson("worker/summary.json", (value) => (value.vars.JWT_ISSUER = "https://clubedojogo-api.prismasoft.net")),
    editJson("worker/summary.json", (value) => (value.vars.WEB_ORIGIN = "https://clubedojogo.prismasoft.net")),
    editJson("worker/summary.json", (value) => delete value.vars),
    editJson("worker/summary.json", (value) => {
      value.signingKey.kid = "lab-otherrun01";
      value.cases[1].body.keys[0].kid = "lab-otherrun01";
    }),
    editJson("worker/summary.json", (value) => (value.cases[3].body = { user: "someone" })),
    editJson("worker/summary.json", (value) => (value.cases[4].body = { ok: true })),
    without("worker/wrangler.log"),
    edit("worker/wrangler.log", () => ""),
    editJson("catalog/summary.json", (value) => (value.commands[2].command = "true")),
    editJson("catalog/summary.json", (value) => (value.snapshot = "data/catalog/other.jsonl.gz")),
    editJson("catalog/summary.json", (value) => (value.published = 1)),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["services"], `case ${index}`));
});

test("flow: hop 4 on another simulator or app, without the home tab or the screenshot, or an installed app that is not the build", () => {
  const cases = [
    edit("flow/hop4.log", (text) => text.replace("Running on clube-lab-test0001-ios", "Running on iPhone 17")),
    edit("flow/hop4.log", (text) => text.replace("00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002")),
    edit("flow/hop4.log", (text) => text.replace('Launch app "com.clubedojogo.mobile.next"', 'Launch app "com.other.app"')),
    edit("flow/hop4.log", (text) => text.replace('Assert that "Início" is visible... COMPLETED\n', "")),
    edit("flow/hop4.log", (text) => text.replace("Take screenshot hop4... COMPLETED\n", "")),
    edit("flow/hop4.log", () => 'Assert that "Clube Lab x" is visible... COMPLETED\nmaestro exit 0\n'),
    editJson("ios/device.json", (value) => (value.forwardedPorts = ["bogus", 0])),
    editJson("ios/device.json", (value) => (value.installed.bundleSha256 = "e".repeat(64))),
    editJson("ios/device.json", (value) => delete value.installed),
    editJson("flow/hop4.json", (value) => (value.installed.binarySha256 = "e".repeat(64))),
    editJson("flow/hop4.json", (value) => delete value.installed),
    editJson("ios/build.json", (value) => (value.settings.EXPO_PUBLIC_API_BASE_URL = "https://clubedojogo.prismasoft.net")),
    editJson("ios/build.json", (value) => delete value.settings),
    editJson("ios/build.json", (value) => (value.entitlements["com.apple.developer.associated-domains"] = ["webcredentials:clubedojogo.prismasoft.net"])),
    editJson("ios/build.json", (value) => (value.entitlements["keychain-access-groups"] = ["com.other.app"])),
    editJson("ios/build.json", (value) => (value.entitlements["keychain-access-groups"] = [`evil${value.bundleId}`])),
    editJson("ios/build.json", (value) => (value.entitlements["application-identifier"] = "F8U78ZN84J.com.other.app")),
    editJson("ios/build.json", (value) => (value.entitlements = {})),
    editJson("ios/build.json", (value) => delete value.entitlements),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["flow"], `case ${index}`));
});

test("flow and measurements: the APK the emulator reports as installed is not the one built", () => {
  assert.deepEqual(failed(without("android/device.json")), ["measurements", "flow"]);
  const other = "b".repeat(64);
  assert.deepEqual(failed(editJson("android/device.json", (value) => (value.installed.sha256 = other))), ["flow"]);
  assert.deepEqual(failed(editJson("android/device.json", (value) => delete value.installed)), ["flow"]);
  assert.deepEqual(failed(editJson("flow/hop3.json", (value) => (value.installed.sha256 = other))), ["flow"]);
  assert.deepEqual(failed(editJson("flow/hop3.json", (value) => delete value.installed)), ["flow"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.installed.sha256 = other))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.installed)), ["measurements"]);
});

test("flow: ports that are not the lab's, an app pointed elsewhere, or a screen that is not the club", () => {
  const cases = [
    editJson("android/device.json", (value) => (value.reversedPorts = ["bogus", 0])),
    editJson("android/device.json", (value) => value.reversedPorts.reverse()),
    editJson("android/build.json", (value) => (value.settings.EXPO_PUBLIC_API_BASE_URL = "https://clubedojogo.prismasoft.net")),
    editJson("android/build.json", (value) => (value.settings.EXPO_PUBLIC_SUPABASE_URL = "https://real.supabase.co")),
    editJson("android/build.json", (value) => delete value.settings),
    editJson("flow/hop3.json", (value) => (value.landedOn = "Outro clube")),
    editJson("flow/hop3.json", (value) => delete value.landedOn),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["flow"], `case ${index}`));
});

test("measurements: a cold start on another device, a throttle counter that went down or no warm-up samples", () => {
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.device.serial = "emulator-5554"))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.device)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.batches[2].thermalThrottle.after.package -= 1))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => delete value.warmupSamples)), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.cores = 4))), ["measurements"]);
  assert.deepEqual(failed(editJson("android/startup.json", (value) => (value.measuredAt = "2020-01-01T00:00:00.000Z"))), ["measurements"]);
});

test("contract: a response tsc accepts that is not what the run asked for", () => {
  const other = `/api/invites/${"D".repeat(43)}`;
  const cases = [
    ["contract/02-healthReady.json", (value) => (value.body.status = "unavailable")],
    ["contract/05-invitePreview.json", (value) => (value.body.club.name = "Outro")],
    ["contract/05-invitePreview.json", (value) => (value.body.member_count = null)],
    ["contract/05-invitePreview.json", (value) => (value.path = other)],
    ["contract/07-inviteAccept.json", (value) => (value.body = {})],
    ["contract/07-inviteAccept.json", (value) => (value.path = other)],
    ["contract/08-invitePreviewUsed.json", (value) => (value.path = other)],
    ["contract/04-inviteCreate.json", (value) => (value.body.url = "http://127.0.0.1:43122/convite/short")],
    ["contract/03-inviteCreateSignedOut.json", (value) => (value.path = "/api/clubs/other/invites")],
  ];
  cases.forEach(([path, change], index) => {
    const files = editJson(path, change);
    files["contract/typecheck/check.ts"] = checked(files);
    assert.deepEqual(failed(files), ["contract"], `case ${index}`);
  });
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
    edit("flow/hop3.png", () => goodEvidence()["flow/hop1.png"]),
    edit("flow/hop3.png", () => png(400, 300, (x, y) => (x === 0 && y === 0 ? [0, 0, 0] : [255, 255, 255]))),
    edit("flow/hop3.png", () => png(400, 300, (x, y) => (y === 0 && x < 40 ? [x, x, x] : [255, 255, 255]))),
  ];
  cases.forEach((files, index) => assert.deepEqual(failed(files), ["artifacts"], `case ${index}`));
});

test("verdict: PASS too early, PASS with a failed audit or report, unknown verdict", () => {
  const done = () => finished(goodEvidence());
  assert.deepEqual(failed({ ...goodEvidence(), "verdict.txt": "PASS\n" }), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "report.md": `${REPORT}\nOverall: FAIL\n` }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "report.md": "" }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(failed({ ...done(), "report.md": "Overall: PASS\n" }, context({ pending: false })), ["verdict"]);
  assert.deepEqual(failed({ ...goodEvidence(), "report.md": "# Lab run\n" }), ["verdict"]);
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
