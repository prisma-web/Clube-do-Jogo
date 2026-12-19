import { createHash } from "node:crypto";
import { declaration } from "../contract/typecheck.mjs";
import { decodePng } from "./png.mjs";

export const SUITES = [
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
].map((script) => ({ script, label: script.replace(":", "-") }));

export const EXPECTED_STEPS = [
  "quality",
  "dependencies",
  ...SUITES.map((suite) => suite.label),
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
  ["invitePreviewUsed", "invitePreview", 404],
].map(([name, key, status]) => ({ name, key, status }));

export const WORKER_CASES = [
  ["health", "GET", "/health", 200],
  ["jwks", "GET", "/.well-known/jwks.json", 200],
  ["methods", "GET", "/v1/auth/methods", 200],
  ["meSignedOut", "GET", "/v1/auth/me", 401],
  ["emailCodeNotConfigured", "POST", "/v1/auth/email/start", 503],
].map(([name, method, path, status]) => ({ name, method, path, status }));
export const CATALOG_COMMANDS = ["migrate", "import", "worker", "portability"];

export const SCREENSHOTS = ["flow/hop1.png", "flow/hop3.png", "flow/hop4.png"];
export const LATENCY = { count: 20, warmup: 5, unit: "ms" };
export const STARTUP = { count: 10, warmup: 5, unit: "ms" };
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

export function latencyStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const middle = Math.floor(n / 2);
  return {
    min: round(sorted[0]),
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

export function gateSteps(files) {
  const recorded = lines(text(files, "steps.txt"));
  const expected = EXPECTED_STEPS.map((label) => `PASS ${label}`);
  const problems = [];
  if (recorded.length !== expected.length) problems.push(`expected ${expected.length} steps, found ${recorded.length}`);
  expected.forEach((line, index) => {
    if (recorded[index] !== line) problems.push(`step ${index + 1} is "${recorded[index] ?? "missing"}", expected "${line}"`);
  });
  return verdictOf("steps", problems.slice(0, 4), `${expected.length} steps passed in order`);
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
  }
  return verdictOf("tests", problems, `${SUITES.length} suites, ${total} tests, all at or above their floors`);
}

function sampleProblems(name, measured, expected) {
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
  return problems.map((problem) => `${name}: ${problem}`);
}

export function gateMeasurements(files) {
  const latency = json(files, "latency.json");
  const startup = json(files, "android/startup.json");
  const build = json(files, "android/build.json");
  const problems = [...sampleProblems("latency", latency, LATENCY), ...sampleProblems("startup", startup, STARTUP)];
  if (typeof latency.target !== "string" || !latency.target.includes("next dev") || !latency.target.includes("not a production build"))
    problems.push("latency: does not say it measures next dev and not a production build");
  if (typeof latency.route !== "string" || !latency.route) problems.push("latency: route is not named");
  if (typeof startup.target !== "string" || !startup.target.includes("emulator") || !startup.target.includes("not a phone"))
    problems.push("startup: does not say it measures an emulator and not a phone");
  const thermal = startup.thermalStatus;
  if (![thermal?.before, thermal?.after].every(Number.isInteger)) problems.push("startup: the device's thermal status before and after is not recorded");
  else if (thermal.before > 0 || thermal.after > 0) problems.push(`startup: the device reported thermal status ${thermal.before} before and ${thermal.after} after`);
  if (!SHA256.test(startup.apk?.sha256 ?? "") || startup.apk.sha256 !== build.apk?.sha256) problems.push("startup: measured another APK than the one this run built");
  return verdictOf(
    "measurements",
    problems,
    `latency median ${latency.stats?.median} ms, p95 ${latency.stats?.p95} ms over ${latency.count} samples; cold start median ${startup.stats?.median} ms, p95 ${startup.stats?.p95} ms over ${startup.count} samples`,
  );
}

function at(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Error(`unreadable time "${value}"`);
  return time;
}

export function gateFlow(files, { dbContainer }) {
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

  expect(hop1.runId === machine.runId, `hop 1 ran as ${hop1.runId}, this run is ${machine.runId}`);
  for (const [who, account] of [["owner", owner], ["second account", guest]])
    expect(String(account.email ?? "").includes(`e2e-${machine.runId}-`), `${who} email does not carry the run id`);
  expect(owner.id && guest.id && owner.id !== guest.id, "owner and second account are not two accounts");
  expect(TOKEN.test(token ?? "") && String(link ?? "").endsWith(`/convite/${token}`), "hop 1 token is not the one in its link");
  expect(CODE.test(code ?? ""), `hop 1 code "${code}" is not a short code`);

  expect(hop2.status === 200, `hop 2 preview answered ${hop2.status}`);
  expect(hop2.request?.path === `/api/invites/${token}`, "hop 2 did not preview hop 1's token");
  expect(hop2.body?.club?.name === hop1.club?.name, "hop 2 club name differs from hop 1");

  expect(hop3.code === code, "hop 3 did not type hop 1's code");
  expect(hop3.expectedClubName === hop2.body?.club?.name, "hop 3 did not expect hop 2's club name");
  expect(hop3.account?.id === guest.id, "hop 3 joined as another account");
  expect(hop3.surface === "android", `hop 3 ran on ${hop3.surface}, not the Android app`);
  expect(hop3.confirmation === `Você entrou em ${hop1.club?.name}`, `the app said "${hop3.confirmation}", not that the account joined hop 1's club`);
  expect(build.revision === revision, `the APK was built from ${build.revision}, the run names ${revision}`);
  expect(SHA256.test(build.apk?.sha256 ?? "") && build.apk.bytes > 1_000_000, "the build recorded no plausible APK");
  expect(installed.apk?.sha256 === build.apk?.sha256, "the emulator got another APK than the one this run built");
  expect(hop3.apk?.sha256 === build.apk?.sha256, "hop 3 ran another APK than the one this run built");
  expect(hop3.device?.serial === installed.serial && hop3.device?.appId === installed.appId, "hop 3 ran on another device or app than the one installed");
  expect(Array.isArray(installed.reversedPorts) && installed.reversedPorts.length === 2, "the emulator's ports to the lab stack are not recorded");

  expect(hop4.surface === "ios", `hop 4 ran on ${hop4.surface}, not the iOS app`);
  expect(hop4.account?.id === guest.id && hop4.account?.email === guest.email, "hop 4 signed in as another account than hop 3's");
  expect(hop4.expectedClubName === hop3.expectedClubName, "hop 4 did not look for hop 3's club");
  const hop4Log = lines(text(files, "flow/hop4.log"));
  expect(hop4Log.includes(`Assert that "${hop3.expectedClubName}" is visible... COMPLETED`), "Maestro's log does not show the iOS app listing hop 3's club");
  expect(hop4Log.at(-1) === "maestro exit 0" && !hop4Log.some((line) => line.endsWith("FAILED")), "Maestro's log does not end in a clean exit");
  expect(iosBuild.revision === revision, `the iOS app was built from ${iosBuild.revision}, the run names ${revision}`);
  expect(SHA256.test(iosBuild.bundleSha256 ?? "") && SHA256.test(iosBuild.binarySha256 ?? ""), "the iOS build recorded no app");
  expect(hop4.build?.bundleSha256 === iosBuild.bundleSha256 && hop4.build?.binarySha256 === iosBuild.binarySha256, "hop 4 ran another iOS build than this run's");
  expect(iosBuild.bundleId === iosDevice.appId && hop4.device?.appId === iosDevice.appId, "the iOS build, the installed app and hop 4 name different apps");
  expect(hop4.device?.udid === iosDevice.udid && hop4.device?.host === iosDevice.host && iosBuild.host === iosDevice.host, "hop 4 ran on another simulator or Mac than the one prepared");
  expect(Array.isArray(iosDevice.forwardedPorts) && iosDevice.forwardedPorts.length === 2, "the simulator's ports to the lab stack are not recorded");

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
  const others = memberships.filter((row) => row.user_id !== guest.id);
  expect(others.length === 1 && others[0].user_id === owner.id && others[0].status === "active", "club has members other than its owner and the second account");

  return verdictOf("flow", problems, `code ${code} and its token joined ${guest.id} to ${club.slug} once`);
}

export function gateContract(files) {
  const summary = json(files, "contract/summary.json");
  const checked = lines(text(files, "contract/typecheck/check.ts"));
  const problems = [];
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
  });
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
  if (worker.stopped !== true) problems.push("the Worker was not stopped");
  if (!Array.isArray(worker.problems) || worker.problems.length) problems.push(`Worker problems: ${[worker.problems].flat().join(", ")}`);

  if (catalog.container !== catalogContainer) problems.push(`catalog ran in ${catalog.container}, the lab's is ${catalogContainer}`);
  const ran = (catalog.commands ?? []).map((command) => command.name);
  if (JSON.stringify(ran) !== JSON.stringify(CATALOG_COMMANDS)) problems.push(`catalog ran ${ran.join(", ") || "nothing"}, expected ${CATALOG_COMMANDS.join(", ")}`);
  if ((catalog.commands ?? []).some((command) => command.exit !== 0)) problems.push("a catalog command failed");
  if (!Number.isInteger(catalog.published) || catalog.published < 1) problems.push(`the catalog holds ${catalog.published} published games after the import`);
  if (!Array.isArray(catalog.leftoverDatabases) || catalog.leftoverDatabases.length)
    problems.push(`catalog tests left databases behind: ${[catalog.leftoverDatabases].flat().join(", ")}`);
  return verdictOf("services", problems.slice(0, 5), `the Worker answered ${WORKER_CASES.length} routes with the lab's key, the catalog worker migrated, imported ${catalog.published} games and passed its two suites`);
}

export function gateArtifacts(files) {
  const problems = [];
  const found = Object.keys(files).filter((path) => path.toLowerCase().endsWith(".png")).sort();
  for (const path of found) if (!SCREENSHOTS.includes(path)) problems.push(`unexpected screenshot ${path}`);
  const sizes = [];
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
      else if (image.colours < 2) problems.push(`${path} has one colour`);
      else sizes.push(`${path} ${image.width}x${image.height} ${image.colours >= 4096 ? "4096+" : image.colours} colours`);
    } catch (error) {
      problems.push(`${path}: ${error.message}`);
    }
  }
  return verdictOf("artifacts", problems, sizes.join(", "));
}

export function gateVerdict(files, { pending }) {
  const verdict = lines(text(files, "verdict.txt"));
  if (pending)
    return verdictOf("verdict", verdict.join() === "FAIL" ? [] : [`verdict is "${verdict.join()}" before the audit`], "FAIL until the audit passes");
  const problems = [];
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
