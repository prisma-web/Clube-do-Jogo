import { createHash } from "node:crypto";
import { declaration } from "../contract/typecheck.mjs";
import { COOLDOWN, throttledBetween } from "../lib/thermal.mjs";
import { decodePng } from "./png.mjs";

export const SUITES = [
  "lab:quality",
  "test",
  "test:domain",
  "test:data",
  "test:api",
  "test:mobile",
  "test:lint",
  "test:release-notes",
  "test:migrations",
  "test:backup",
  "test:media-cli",
  "test:cf-api",
].map((script) => ({ script, label: script === "lab:quality" ? "quality" : script.replace(":", "-") }));

export const EXPECTED_STEPS = [
  "quality",
  "dependencies",
  ...SUITES.map((suite) => suite.label).filter((label) => label !== "quality"),
  "reset",
  "worker",
  "catalog",
  "contract",
  "latency",
  "clean",
  "android-build",
  "ios-build",
  "android-up",
  "ios-up",
  "startup",
  "flow",
  "state",
];

export const CONTRACT_CASES = [
  ["health", "health", 200],
  ["healthReady", "healthReady", 200],
  ["inviteCreateSignedOut", "clubInviteCreate", 401],
  ["inviteCreate", "clubInviteCreate", 200],
  ["invitePreview", "invitePreview", 200],
  ["invitePreviewMalformed", "invitePreview", 404],
  ["inviteAccept", "inviteAccept", 200],
  ["invitePreviewUsed", "invitePreview", 410],
].map(([name, key, status]) => ({ name, key, status }));

export const WORKER_CASES = [
  ["health", "GET", "/health", 200],
  ["jwks", "GET", "/.well-known/jwks.json", 200],
  ["methods", "GET", "/v1/auth/methods", 200],
  ["meSignedOut", "GET", "/v1/auth/me", 401],
  ["emailCodeNotConfigured", "POST", "/v1/auth/email/start", 503],
].map(([name, method, path, status]) => ({ name, method, path, status }));
export const CATALOG = { snapshot: "data/catalog/pilot-20260908.jsonl.gz", published: 100 };
export const CATALOG_COMMANDS = [
  ["migrate", "apps/catalog-worker/src/cli.ts migrate"],
  ["import", `apps/catalog-worker/src/portable-snapshot.ts import ${CATALOG.snapshot}`],
  ["worker", "infra/catalog-db/test-worker-local.ts"],
  ["portability", "infra/catalog-db/test-portability-local.ts"],
].map(([name, command]) => ({ name, command }));

export const SCREENSHOTS = ["flow/hop1.png", "flow/hop3.png", "flow/hop4.png"];
export const LATENCY = { count: 100, warmup: 25, batches: 5, unit: "ms", route: "accountExport", attempts: 5 };
export const STARTUP = { count: 10, warmup: 5, batches: 5, unit: "ms", attempts: 5 };
export const SCREENSHOT = { colours: 64, dominant: 0.9 };
const COUNTS = ["tests", "pass", "fail", "cancelled", "skipped", "todo"];
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const SHA = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;

const round = (value) => Math.round(value * 1000) / 1000;
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function text(files, path) {
  const value = files[path];
  return value === undefined ? undefined : Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
}

function json(files, path) {
  const raw = text(files, path);
  if (raw === undefined) throw Error(`${path} is missing`);
  try {
    return JSON.parse(raw);
  } catch {
    throw Error(`${path} is not JSON`);
  }
}

function lines(raw) {
  return (raw ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
}

function verdictOf(gate, problems, passReason) {
  return problems.length
    ? { gate, status: "fail", reason: problems.join("; ") }
    : { gate, status: "pass", reason: passReason };
}

function guarded(gate, check) {
  try {
    return check();
  } catch (error) {
    return { gate, status: "fail", reason: error.message };
  }
}

const ENTITLEMENTS = ["application-identifier", "keychain-access-groups"];

export function entitlementProblem(entitlements, appId) {
  const names = Object.keys(entitlements ?? {});
  const others = names.filter((name) => !ENTITLEMENTS.includes(name));
  if (others.length) return `carries ${others.join(", ")}; the lab's build may hold only its Keychain group, so that it reaches no associated domain`;
  const own = (value) => typeof value === "string" && value.replace(/^[A-Z0-9]{10}\./, "") === appId;
  if (names.includes("application-identifier") && !own(entitlements["application-identifier"])) return "names another application-identifier than the lab's app";
  const groups = entitlements?.["keychain-access-groups"];
  if (!Array.isArray(groups) || groups.length !== 1 || !own(groups[0])) return "has no Keychain group of its own, so it cannot keep a session";
  return null;
}

export function latencyStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const middle = Math.floor(n / 2);
  return {
    min: round(sorted[0]),
    p25: round(sorted[Math.ceil(0.25 * n) - 1]),
    median: round(n % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2),
    p95: round(sorted[Math.ceil(0.95 * n) - 1]),
    max: round(sorted[n - 1]),
    mean: round(sorted.reduce((sum, value) => sum + value, 0) / n),
  };
}

export function parseSuiteCounts(raw) {
  const counts = {};
  for (const name of COUNTS) {
    const found = [...raw.matchAll(new RegExp(`^(?:ℹ|#) ${name} (\\d+)$`, "gm"))];
    if (found.length !== 1) throw Error(`expected one "${name}" count, found ${found.length}`);
    counts[name] = Number(found[0][1]);
  }
  return counts;
}

export function gateRevisions(files, { head, porcelain }) {
  const problems = [];
  const recorded = lines(text(files, "revisions.txt"));
  if (!recorded.length) problems.push("revisions.txt is missing or empty");
  else if (recorded.length !== 1) problems.push(`expected one repository, found ${recorded.length}`);
  const [dir, revision] = (recorded[0] ?? "").split(/\s+/);
  if (recorded.length && (dir !== "." || !SHA.test(revision ?? ""))) problems.push(`unreadable revision line "${recorded[0]}"`);
  else if (recorded.length && revision !== head) problems.push(`recorded ${revision}, checkout is at ${head}`);
  if (porcelain.trim()) problems.push(`checkout has uncommitted changes: ${lines(porcelain).slice(0, 5).join(", ")}`);
  return verdictOf("revisions", problems, `evidence names ${head}, checkout clean`);
}

export function gateSteps(files, { steps }) {
  const recorded = lines(text(files, "steps.txt"));
  const expected = EXPECTED_STEPS.map((label) => `PASS ${label}`);
  const problems = [];
  if (recorded.length !== expected.length) problems.push(`expected ${expected.length} steps, found ${recorded.length}`);
  expected.forEach((line, index) => {
    if (recorded[index] !== line) problems.push(`step ${index + 1} is "${recorded[index] ?? "missing"}", expected "${line}"`);
  });
  const table = (steps ?? []).map((step) => step.label);
  if (JSON.stringify(table) !== JSON.stringify(EXPECTED_STEPS)) problems.push("the committed step table does not list the expected steps");
  for (const { label, command } of steps ?? []) {
    const log = text(files, `${label}.log`);
    if (log === undefined) problems.push(`${label}.log is missing`);
    else if (log.split("\n")[0] !== `$ ${command}`) problems.push(`${label}.log does not start with the committed command "$ ${command}"`);
    else if (!lines(log).slice(1).length) problems.push(`${label}.log has no output`);
  }
  const timings = lines(text(files, "timings.txt"));
  const timed = [...EXPECTED_STEPS, "total"];
  if (timings.length !== timed.length || !timed.every((label, index) => new RegExp(`^${label} \\d+$`).test(timings[index])))
    problems.push("timings.txt does not time every step and the total");
  if (!lines(text(files, "report.log")).length) problems.push("report.log is missing or empty");
  return verdictOf("steps", problems.slice(0, 4), `${expected.length} steps passed in order, each with the output of its committed command`);
}

export function gateTests(files, { floors }) {
  const problems = [];
  let total = 0;
  for (const { label, script } of SUITES) {
    const raw = text(files, `${label}.log`);
    const floor = floors?.[script];
    if (!floor) {
      problems.push(`${script}: no floor`);
      continue;
    }
    if (raw === undefined) {
      problems.push(`${script}: ${label}.log is missing`);
      continue;
    }
    let counts;
    try {
      counts = parseSuiteCounts(raw);
    } catch (error) {
      problems.push(`${script}: ${error.message}`);
      continue;
    }
    total += counts.tests;
    if (counts.fail || counts.cancelled) problems.push(`${script}: ${counts.fail} failed, ${counts.cancelled} cancelled`);
    if (counts.pass + counts.skipped + counts.todo !== counts.tests)
      problems.push(`${script}: pass ${counts.pass} + skipped ${counts.skipped} + todo ${counts.todo} is not tests ${counts.tests}`);
    if (counts.tests < floor.tests) problems.push(`${script}: ${counts.tests} tests, floor ${floor.tests}`);
    if (counts.pass < floor.pass) problems.push(`${script}: ${counts.pass} passed, floor ${floor.pass}`);
    if (counts.skipped > floor.tests - floor.pass)
      problems.push(`${script}: ${counts.skipped} skipped, the floors allow ${floor.tests - floor.pass}`);
    if (counts.todo) problems.push(`${script}: ${counts.todo} todo`);
  }
  return verdictOf("tests", problems, `${SUITES.length} suites, ${total} tests, all at or above their floors`);
}

function sampleProblems(name, measured, expected, machine) {
  const problems = [];
  const samples = measured.samples;
  if (measured.unit !== expected.unit) problems.push(`unit is ${measured.unit}, expected ${expected.unit}`);
  if (measured.warmup !== expected.warmup) problems.push(`warm-up is ${measured.warmup}, expected ${expected.warmup}`);
  if (measured.count !== expected.count) problems.push(`count is ${measured.count}, expected ${expected.count}`);
  if (!Array.isArray(samples) || samples.length !== measured.count)
    problems.push(`${samples?.length ?? 0} raw samples for a count of ${measured.count}`);
  else if (!samples.every((value) => Number.isFinite(value) && value > 0)) problems.push("a sample is not a positive number");
  else if (JSON.stringify(latencyStats(samples)) !== JSON.stringify(measured.stats))
    problems.push(`reported ${JSON.stringify(measured.stats)}, raw samples give ${JSON.stringify(latencyStats(samples))}`);
  if (measured.throttled !== false) problems.push("measurement was throttled or does not say");
  const load = measured.loadAverage;
  if (![load?.before, load?.after].every((value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)))
    problems.push("load average before and after is not recorded");
  if (!Number.isInteger(measured.cores) || measured.cores < 1) problems.push("core count is not recorded");
  else if (measured.cores !== machine.cores) problems.push(`measured on ${measured.cores} cores, the run's machine has ${machine.cores}`);
  const warm = measured.warmupSamples;
  if (!Array.isArray(warm) || warm.length !== measured.warmup || !warm.every((value) => Number.isFinite(value) && value > 0))
    problems.push(`${warm?.length ?? 0} raw warm-up samples for a warm-up of ${measured.warmup}`);
  if (typeof measured.measuredAt !== "string" || !(at(measured.measuredAt) >= at(machine.startedAt)))
    problems.push("was not measured during this run");
  return problems.map((problem) => `${name}: ${problem}`);
}

const counts = (pair) =>
  [pair?.before?.core, pair?.before?.package, pair?.after?.core, pair?.after?.package].every((value) => Number.isInteger(value) && value >= 0);

function lastJson(raw) {
  try {
    return JSON.parse(lines(raw).at(-1));
  } catch {
    return null;
  }
}

function guardProblems(guard, expected) {
  const problems = [];
  const throttle = guard?.thermalThrottle;
  if (!counts(throttle)) problems.push("the machine's thermal throttle counters before and after are not recorded");
  else if (throttle.after.core < throttle.before.core || throttle.after.package < throttle.before.package)
    problems.push("a thermal throttle counter went down during the measurement");
  else if (throttledBetween(throttle.before, throttle.after))
    problems.push(
      `the machine throttled during the measurement: core ${throttle.before.core}→${throttle.after.core}, package ${throttle.before.package}→${throttle.after.package}`,
    );
  const discarded = guard?.discardedAttempts;
  if (!Array.isArray(discarded) || discarded.length >= expected.attempts)
    problems.push(`discarded attempts are not recorded, or there are ${expected.attempts} or more`);
  else if (!discarded.every((attempt) => counts(attempt) && throttledBetween(attempt.before, attempt.after)))
    problems.push("an attempt was discarded although the throttle counters it recorded did not move");
  else if (!discarded.every(({ samples }) => samples?.length === expected.count / expected.batches && samples.every((value) => Number.isFinite(value) && value > 0)))
    problems.push("a discarded attempt does not record its samples");
  const cooldown = guard?.cooldown;
  if (!["quietMs", "limitMs", "intervalMs"].every((key) => cooldown?.[key] === COOLDOWN[key]))
    problems.push(`did not wait with the lab's cooldown ${JSON.stringify(COOLDOWN)}`);
  else if (!(cooldown.waitedMs >= cooldown.quietMs && cooldown.waitedMs <= cooldown.limitMs + cooldown.quietMs))
    problems.push(`waited ${cooldown.waitedMs} ms for the machine to settle, outside ${cooldown.quietMs} to ${cooldown.limitMs + cooldown.quietMs} ms`);
  return problems;
}

function throttleProblems(name, guards, expected, log) {
  const problems = guards.flatMap((guard) => guardProblems(guard, expected));
  const recorded = guards.flatMap((guard) => (guard?.discardedAttempts ?? []).map((attempt, index) => `Attempt ${index + 1} was throttled: ${JSON.stringify(attempt)}`));
  if (JSON.stringify(lines(log).filter((line) => /^Attempt \d+ was throttled: /.test(line))) !== JSON.stringify(recorded))
    problems.push("its log reports other throttled attempts than the ones recorded");
  if (JSON.stringify(lastJson(log)?.thermalThrottle) !== JSON.stringify(guards.map((guard) => guard?.thermalThrottle)))
    problems.push("its log ends with other thermal throttle counters than the ones recorded");
  return problems.map((problem) => `${name}: ${problem}`);
}

function batchProblems(measured, expected) {
  const { batches } = measured;
  const problems = [];
  if (!Array.isArray(batches) || batches.length !== expected.batches) return [`${batches?.length ?? 0} batches, expected ${expected.batches}`];
  if (!batches.every((batch) => batch?.samples?.length === expected.count / expected.batches && batch.warmupSamples?.length === expected.warmup / expected.batches))
    problems.push("a batch has another number of samples or warm-up samples");
  if (!batches.every((batch) => [batch?.loadAverage?.before, batch?.loadAverage?.after].every((load) => load?.length === 3 && load.every(Number.isFinite))))
    problems.push("a batch does not record its load average");
  if (JSON.stringify([batches[0]?.loadAverage?.before, batches.at(-1)?.loadAverage?.after]) !== JSON.stringify([measured.loadAverage?.before, measured.loadAverage?.after]))
    problems.push("the load average is not the one of its first and last batches");
  for (const key of ["samples", "warmupSamples"])
    if (JSON.stringify(batches.flatMap((batch) => batch?.[key])) !== JSON.stringify(measured[key])) problems.push(`${key} are not the ones of its batches`);
  return problems;
}

export function gateMeasurements(files) {
  const latency = json(files, "latency.json");
  const startup = json(files, "android/startup.json");
  const build = json(files, "android/build.json");
  const machine = json(files, "machine.json");
  const measured = { latency: [latency, LATENCY], startup: [startup, STARTUP] };
  const problems = Object.entries(measured).flatMap(([name, [value, expected]]) => [
    ...sampleProblems(name, value, expected, machine),
    ...batchProblems(value, expected).map((problem) => `${name}: ${problem}`),
    ...throttleProblems(name, Array.isArray(value.batches) ? value.batches : [], expected, text(files, `${name}.log`)),
  ]);
  if (latency.signedIn !== true) problems.push("latency: the request was not signed in");
  if (typeof latency.target !== "string" || !latency.target.includes("next dev") || !latency.target.includes("not a production build"))
    problems.push("latency: does not say it measures next dev and not a production build");
  if (latency.route !== LATENCY.route) problems.push(`latency: route is ${latency.route}, expected ${LATENCY.route}`);
  if (typeof startup.target !== "string" || !startup.target.includes("emulator") || !startup.target.includes("not a phone"))
    problems.push("startup: does not say it measures an emulator and not a phone");
  if (!SHA256.test(startup.apk?.sha256 ?? "") || startup.apk.sha256 !== build.apk?.sha256) problems.push("startup: measured another APK than the one this run built");
  if (startup.installed?.sha256 !== build.apk?.sha256) problems.push("startup: the APK installed on the emulator when it was measured is not the one this run built");
  const device = json(files, "android/device.json");
  if (!startup.device?.serial || startup.device.serial !== device.serial || startup.device.avd !== device.avd)
    problems.push("startup: measured on another device than the one this run set up");
  return verdictOf(
    "measurements",
    problems,
    `latency p25 ${latency.stats?.p25} ms, median ${latency.stats?.median} ms, p95 ${latency.stats?.p95} ms over ${latency.count} samples; cold start median ${startup.stats?.median} ms, p95 ${startup.stats?.p95} ms over ${startup.count} samples`,
  );
}

function at(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Error(`unreadable time "${value}"`);
  return time;
}

function retyped(typecheck, names) {
  if (!typecheck) return ["the audit did not run tsc on the recorded responses"];
  if (typecheck.error) return [`tsc could not check the recorded responses: ${typecheck.error}`];
  const failing = (typecheck.failing ?? []).filter((name) => names.includes(name));
  if (failing.length) return [`tsc refuses the recorded response of ${failing.join(", ")}`];
  if (!typecheck.ok && !(typecheck.failing ?? []).length) return ["tsc failed on the recorded responses"];
  return [];
}

export function gateFlow(files, { dbContainer, typecheck }) {
  const hop1 = json(files, "flow/hop1.json");
  const hop2 = json(files, "flow/hop2.json");
  const hop3 = json(files, "flow/hop3.json");
  const hop4 = json(files, "flow/hop4.json");
  const iosBuild = json(files, "ios/build.json");
  const iosDevice = json(files, "ios/device.json");
  const state = json(files, "flow/state.json");
  const machine = json(files, "machine.json");
  const build = json(files, "android/build.json");
  const installed = json(files, "android/device.json");
  const revision = lines(text(files, "revisions.txt"))[0]?.split(/\s+/)[1];
  const problems = [];
  const expect = (condition, message) => condition || problems.push(message);
  const { token, code, link } = hop1.invite ?? {};
  const owner = hop1.owner ?? {};
  const guest = hop2.account ?? {};
  const started = at(hop1.startedAt);
  problems.push(...retyped(typecheck, ["hop2"]));

  expect(started >= at(machine.startedAt), "hop 1 started before this run");
  expect(hop1.runId === machine.runId, `hop 1 ran as ${hop1.runId}, this run is ${machine.runId}`);
  for (const [who, account] of [["owner", owner], ["second account", guest]])
    expect(String(account.email ?? "").includes(`e2e-${machine.runId}-`), `${who} email does not carry the run id`);
  expect(owner.id && guest.id && owner.id !== guest.id, "owner and second account are not two accounts");
  expect(TOKEN.test(token ?? "") && String(link ?? "").endsWith(`/convite/${token}`), "hop 1 token is not the one in its link");
  expect(CODE.test(code ?? ""), `hop 1 code "${code}" is not a short code`);

  expect(hop2.status === 200, `hop 2 preview answered ${hop2.status}`);
  expect(hop2.request?.path === `/api/invites/${token}`, "hop 2 did not preview hop 1's token");
  expect(hop2.body?.club?.name === hop1.club?.name, "hop 2 club name differs from hop 1");
  expect(hop2.body?.member_count === 1, `hop 2 counted ${hop2.body?.member_count} members before the second account joined`);
  expect(hop2.body?.inviter === null && hop2.body.members?.length === 0, "hop 2 names people of the club");

  expect(hop3.code === code, "hop 3 did not type hop 1's code");
  expect(hop3.expectedClubName === hop2.body?.club?.name, "hop 3 did not expect hop 2's club name");
  expect(hop3.account?.id === guest.id, "hop 3 joined as another account");
  expect(hop3.surface === "android", `hop 3 ran on ${hop3.surface}, not the Android app`);
  expect(hop3.confirmation === `Você entrou em ${hop1.club?.name}`, `the app said "${hop3.confirmation}", not that the account joined hop 1's club`);
  expect(build.revision === revision, `the APK was built from ${build.revision}, the run names ${revision}`);
  expect(SHA256.test(build.apk?.sha256 ?? "") && build.apk.bytes > 1_000_000, "the build recorded no plausible APK");
  expect(installed.apk?.sha256 === build.apk?.sha256, "the emulator got another APK than the one this run built");
  expect(installed.installed?.sha256 === build.apk?.sha256, "the APK the emulator reported as installed is not the one this run built");
  expect(hop3.apk?.sha256 === build.apk?.sha256, "hop 3 ran another APK than the one this run built");
  expect(hop3.installed?.sha256 === build.apk?.sha256, "the APK installed on the emulator when hop 3 ran is not the one this run built");
  expect(hop3.landedOn === hop1.club?.name, `hop 3 ended on "${hop3.landedOn}", not on hop 1's club`);
  const ports = machine.lab?.ports ?? {};
  const local = (port) => `http://127.0.0.1:${port}`;
  const settings = build.settings ?? {};
  expect(
    settings.EXPO_LOCAL_HTTP === "1" &&
      settings.EXPO_PUBLIC_SUPABASE_URL === local(ports.api) &&
      settings.EXPO_PUBLIC_API_BASE_URL === local(ports.web) &&
      settings.EXPO_PUBLIC_SITE_URL === local(ports.web),
    "the APK was not built against this lab's stack",
  );
  expect(hop3.device?.serial === installed.serial && hop3.device?.appId === installed.appId, "hop 3 ran on another device or app than the one installed");
  expect(JSON.stringify(installed.reversedPorts) === JSON.stringify([ports.api, ports.web]), "the emulator's ports do not lead to this lab's API and web");

  expect(hop4.surface === "ios", `hop 4 ran on ${hop4.surface}, not the iOS app`);
  expect(hop4.account?.id === guest.id && hop4.account?.email === guest.email, "hop 4 signed in as another account than hop 3's");
  expect(hop4.expectedClubName === hop3.expectedClubName, "hop 4 did not look for hop 3's club");
  const hop4Log = lines(text(files, "flow/hop4.log"));
  expect(hop4Log.includes(`Assert that "${hop3.expectedClubName}" is visible... COMPLETED`), "Maestro's log does not show the iOS app listing hop 3's club");
  expect(hop4Log.at(-1) === "maestro exit 0" && !hop4Log.some((line) => line.endsWith("FAILED")), "Maestro's log does not end in a clean exit");
  expect(
    (hop4Log[0] ?? "").startsWith(`Running on ${iosDevice.simulator} - `) && (hop4Log[0] ?? "").endsWith(` - ${iosDevice.udid}`),
    "Maestro's log does not start on the simulator this run prepared",
  );
  for (const line of [`Launch app "${iosDevice.appId}" with clear state and clear keychain... COMPLETED`, 'Assert that "Início" is visible... COMPLETED', "Take screenshot hop4... COMPLETED"])
    expect(hop4Log.includes(line), `Maestro's log has no "${line}"`);
  for (const [who, installedApp] of [["the simulator", iosDevice.installed], ["hop 4", hop4.installed]])
    expect(
      installedApp?.bundleSha256 === iosBuild.bundleSha256 && installedApp?.binarySha256 === iosBuild.binarySha256,
      `the app ${who} found installed is not the iOS build of this run`,
    );
  const iosSettings = iosBuild.settings ?? {};
  expect(
    iosSettings.EXPO_PUBLIC_SUPABASE_URL === local(ports.api) && iosSettings.EXPO_PUBLIC_API_BASE_URL === local(ports.web) && iosSettings.EXPO_PUBLIC_SITE_URL === local(ports.web),
    "the iOS app was not built against this lab's stack",
  );
  const refused = entitlementProblem(iosBuild.entitlements, iosDevice.appId);
  expect(!refused, `the iOS build ${refused}`);
  expect(iosBuild.revision === revision, `the iOS app was built from ${iosBuild.revision}, the run names ${revision}`);
  expect(SHA256.test(iosBuild.bundleSha256 ?? "") && SHA256.test(iosBuild.binarySha256 ?? ""), "the iOS build recorded no app");
  expect(hop4.build?.bundleSha256 === iosBuild.bundleSha256 && hop4.build?.binarySha256 === iosBuild.binarySha256, "hop 4 ran another iOS build than this run's");
  expect(iosBuild.bundleId === iosDevice.appId && hop4.device?.appId === iosDevice.appId, "the iOS build, the installed app and hop 4 name different apps");
  expect(hop4.device?.udid === iosDevice.udid && hop4.device?.host === iosDevice.host && iosBuild.host === iosDevice.host, "hop 4 ran on another simulator or Mac than the one prepared");
  expect(JSON.stringify(iosDevice.forwardedPorts) === JSON.stringify([ports.api, ports.web]), "the simulator's ports do not lead to this lab's API and web");

  expect(state.container === dbContainer, `state read from ${state.container}, the lab database is ${dbContainer}`);
  const club = state.club ?? {};
  expect(club.slug === hop1.club?.slug && club.name === hop1.club?.name, "state club is not hop 1's club");
  expect(club.created_by === owner.id, "state club was not created by hop 1's owner");
  expect(at(club.created_at) >= started, "state club is older than this run");

  const invites = (state.invites ?? []).filter((invite) => invite.token_hash === sha256(token ?? ""));
  expect(invites.length === 1, `hop 1 token maps to ${invites.length} invites`);
  const invite = invites[0] ?? {};
  expect(invite.code_hash === sha256(String(code ?? "").replace("-", "")), "hop 1 code does not belong to hop 1's invite");
  expect(invite.club_id === club.id, "invite belongs to another club");
  expect(invite.uses === 1 && invite.revoked_at === null, `invite used ${invite.uses} times, revoked ${invite.revoked_at}`);

  const memberships = state.memberships ?? [];
  const joined = memberships.filter((row) => row.user_id === guest.id);
  expect(joined.length === 1, `second account has ${joined.length} memberships in the club`);
  const membership = joined[0] ?? {};
  expect(membership.status === "active" && membership.role === "member", `membership is ${membership.status} ${membership.role}`);
  expect(membership.joined_at && at(membership.joined_at) >= started, "membership is older than this run");
  expect(state.queriedAt && membership.joined_at && at(state.queriedAt) >= at(membership.joined_at), "state was read before the second account joined");
  const others = memberships.filter((row) => row.user_id !== guest.id);
  expect(others.length === 1 && others[0].user_id === owner.id && others[0].status === "active", "club has members other than its owner and the second account");

  return verdictOf("flow", problems, `code ${code} and its token joined ${guest.id} to ${club.slug} once`);
}

export function gateContract(files, { typecheck }) {
  const summary = json(files, "contract/summary.json");
  const checked = lines(text(files, "contract/typecheck/check.ts"));
  const { runId } = json(files, "machine.json");
  const problems = retyped(typecheck, CONTRACT_CASES.map((item) => item.name));
  const bodies = {};
  if (summary.typecheck !== true) problems.push("the type check did not pass");
  if (!Array.isArray(summary.problems) || summary.problems.length) problems.push(`recorded problems: ${[summary.problems].flat().join(", ")}`);
  const recorded = (summary.cases ?? []).map(({ name, key, status }) => ({ name, key, status }));
  if (JSON.stringify(recorded) !== JSON.stringify(CONTRACT_CASES)) problems.push("summary does not list the expected requests and statuses");
  CONTRACT_CASES.forEach((expected, index) => {
    const path = `contract/${String(index + 1).padStart(2, "0")}-${expected.name}.json`;
    const item = json(files, path);
    if (item.name !== expected.name || item.key !== expected.key || item.status !== expected.status)
      problems.push(`${path} is ${item.key} ${item.status}, expected ${expected.key} ${expected.status}`);
    else if (!checked.includes(declaration(item))) problems.push(`${path} is not the response tsc checked`);
    bodies[expected.name] = item;
  });
  const expect = (condition, message) => condition || problems.push(message);
  const token = /\/convite\/([A-Za-z0-9_-]{43})$/.exec(bodies.inviteCreate?.body?.url ?? "")?.[1];
  expect(bodies.health?.body?.status === "ok", "health did not answer ok");
  expect(bodies.healthReady?.body?.status === "ready", `health/ready answered ${bodies.healthReady?.body?.status}`);
  expect(token, "the created invite URL carries no token");
  expect(bodies.inviteCreateSignedOut?.path === bodies.inviteCreate?.path, "the signed-out request went to another club");
  for (const name of ["invitePreview", "inviteAccept", "invitePreviewUsed"])
    expect(bodies[name]?.path === `/api/invites/${token}`, `${name} did not use the created invite's token`);
  expect(bodies.invitePreview?.body?.club?.name === `Contrato ${runId}`, "the preview names another club");
  expect(bodies.invitePreview?.body?.member_count === 1, `the preview counts ${bodies.invitePreview?.body?.member_count} members`);
  expect(bodies.inviteAccept?.body?.slug === `contrato-${runId}`, `accepting returned slug ${bodies.inviteAccept?.body?.slug}`);
  return verdictOf("contract", problems.slice(0, 4), `${CONTRACT_CASES.length} responses are the ones tsc checked against their contract entries`);
}

export function gateServices(files, { catalogContainer }) {
  const worker = json(files, "worker/summary.json");
  const catalog = json(files, "catalog/summary.json");
  const problems = [];
  const got = (worker.cases ?? []).map(({ name, method, path, status }) => ({ name, method, path, status }));
  if (JSON.stringify(got) !== JSON.stringify(WORKER_CASES)) problems.push("the Worker did not answer the expected routes with the expected statuses");
  const body = (name) => (worker.cases ?? []).find((item) => item.name === name)?.body;
  if (body("health")?.ok !== true) problems.push("the Worker's /health did not say ok");
  const key = body("jwks")?.keys?.[0] ?? {};
  const given = worker.signingKey ?? {};
  if (!given.x || key.x !== given.x || key.y !== given.y || key.kid !== given.kid || key.d !== undefined)
    problems.push("the Worker's JWKS is not the public half of the key this run gave it");
  if (JSON.stringify(body("methods")) !== JSON.stringify({ methods: ["google"] })) problems.push("the Worker offers sign-in methods the lab did not configure");
  const machine = json(files, "machine.json");
  const origin = `http://127.0.0.1:${machine.lab?.workerPort}`;
  if (worker.origin !== origin) problems.push(`the Worker answered at ${worker.origin}, the lab's is ${origin}`);
  if (worker.vars?.JWT_ISSUER !== origin || worker.vars?.WEB_ORIGIN !== `http://127.0.0.1:${machine.lab?.ports?.web}`)
    problems.push("the Worker ran with another issuer or web origin than the lab's");
  if (given.kid !== `lab-${machine.runId}`) problems.push(`the Worker's key is ${given.kid}, not this run's`);
  if (JSON.stringify(body("meSignedOut")) !== JSON.stringify({ error: "unauthorized" })) problems.push("the Worker answered a signed-out /v1/auth/me with something other than unauthorized");
  if (JSON.stringify(body("emailCodeNotConfigured")) !== JSON.stringify({ error: "not_configured" }))
    problems.push("the Worker's e-mail sign-in did not say it is not configured");
  if (!lines(text(files, "worker/wrangler.log")).length) problems.push("worker/wrangler.log is missing or empty");
  if (worker.stopped !== true) problems.push("the Worker was not stopped");
  if (!Array.isArray(worker.problems) || worker.problems.length) problems.push(`Worker problems: ${[worker.problems].flat().join(", ")}`);

  if (catalog.container !== catalogContainer) problems.push(`catalog ran in ${catalog.container}, the lab's is ${catalogContainer}`);
  const ran = (catalog.commands ?? []).map(({ name, command }) => ({ name, command }));
  if (JSON.stringify(ran) !== JSON.stringify(CATALOG_COMMANDS))
    problems.push(`catalog ran ${ran.map((item) => item.command).join(", ") || "nothing"}, expected ${CATALOG_COMMANDS.map((item) => item.command).join(", ")}`);
  if (catalog.snapshot !== CATALOG.snapshot) problems.push(`catalog imported ${catalog.snapshot}, expected ${CATALOG.snapshot}`);
  if ((catalog.commands ?? []).some((command) => command.exit !== 0)) problems.push("a catalog command failed");
  if (!Number.isInteger(catalog.published) || catalog.published < CATALOG.published)
    problems.push(`the catalog holds ${catalog.published} published games after the import, the pilot snapshot has ${CATALOG.published}`);
  if (!Array.isArray(catalog.leftoverDatabases) || catalog.leftoverDatabases.length)
    problems.push(`catalog tests left databases behind: ${[catalog.leftoverDatabases].flat().join(", ")}`);
  return verdictOf("services", problems.slice(0, 5), `the Worker answered ${WORKER_CASES.length} routes with the lab's key, the catalog worker migrated, imported ${catalog.published} games and passed its two suites`);
}

export function gateArtifacts(files) {
  const problems = [];
  const found = Object.keys(files).filter((path) => path.toLowerCase().endsWith(".png")).sort();
  for (const path of found) if (!SCREENSHOTS.includes(path)) problems.push(`unexpected screenshot ${path}`);
  const sizes = [];
  const digests = new Map();
  for (const path of SCREENSHOTS) {
    const data = files[path];
    if (!Buffer.isBuffer(data)) {
      problems.push(`${path} is missing`);
      continue;
    }
    try {
      const image = decodePng(data);
      if (image.width < 320 || image.width > 8192 || image.height < 200 || image.height > 32768)
        problems.push(`${path} is ${image.width}x${image.height}`);
      else if (image.colours < SCREENSHOT.colours) problems.push(`${path} has ${image.colours} colours, a screen has at least ${SCREENSHOT.colours}`);
      else if (image.dominant > SCREENSHOT.dominant)
        problems.push(`${path} is ${Math.round(image.dominant * 1000) / 10}% one colour`);
      else if (digests.has(sha256(data))) problems.push(`${path} is the same image as ${digests.get(sha256(data))}`);
      else sizes.push(`${path} ${image.width}x${image.height} ${image.colours >= 4096 ? "4096+" : image.colours} colours`);
      digests.set(sha256(data), path);
    } catch (error) {
      problems.push(`${path}: ${error.message}`);
    }
  }
  return verdictOf("artifacts", problems, sizes.join(", "));
}

function reportProblems(files) {
  const report = text(files, "report.md") ?? "";
  let runId;
  try {
    runId = json(files, "machine.json").runId;
  } catch {
    return ["machine.json is unreadable"];
  }
  const problems = [];
  if (!report.startsWith(`# Lab run ${runId}\n`)) problems.push("report.md is not the report of this run");
  const [revision] = lines(text(files, "revisions.txt"));
  if (revision && !report.includes(`\`${revision}\``)) problems.push("report.md does not name the recorded revision");
  return problems;
}

export function gateVerdict(files, { pending }) {
  const verdict = lines(text(files, "verdict.txt"));
  if (pending)
    return verdictOf(
      "verdict",
      [...(verdict.join() === "FAIL" ? [] : [`verdict is "${verdict.join()}" before the audit`]), ...reportProblems(files)],
      "FAIL until the audit passes",
    );
  const problems = reportProblems(files);
  if (verdict.join() !== "PASS") problems.push(`verdict is "${verdict.join()}"`);
  let quality = {};
  try {
    quality = json(files, "quality.json");
  } catch (error) {
    problems.push(error.message);
  }
  const passed = new Set((quality.results ?? []).filter((result) => result.status === "pass").map((result) => result.gate));
  if (quality.status !== "pass" || !GATES.every((gate) => passed.has(gate)))
    problems.push("the audit recorded during the run did not pass every gate");
  if (lines(text(files, "report.md")).at(-1) !== "Overall: PASS") problems.push("report does not end in Overall: PASS");
  return verdictOf("verdict", problems, "PASS, recorded after an audit that passed every gate");
}

const CHECKS = {
  revisions: gateRevisions,
  steps: gateSteps,
  tests: gateTests,
  measurements: gateMeasurements,
  contract: gateContract,
  services: gateServices,
  flow: gateFlow,
  artifacts: gateArtifacts,
  verdict: gateVerdict,
};

export const GATES = Object.keys(CHECKS);

export function audit(files, context) {
  const results = GATES.map((gate) => guarded(gate, () => CHECKS[gate](files, context)));
  return { status: results.every((result) => result.status === "pass") ? "pass" : "fail", results };
}
