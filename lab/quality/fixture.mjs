import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { CATALOG, CATALOG_COMMANDS, CONTRACT_CASES, EXPECTED_STEPS, SUITES, WORKER_CASES, audit, latencyStats } from "../audit/gates.mjs";
import { declaration } from "../contract/typecheck.mjs";

export const HEAD = "0123456789abcdef0123456789abcdef01234567";
export const DB_CONTAINER = "supabase_db_clube-lab-test0001";
export const RUN_ID = "lab0run001";
export const CATALOG_CONTAINER = "clube-lab-test0001-catalog-database-1";

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function png(width, height, pixel = (x, y) => [x % 256, y % 256, 128]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) row.set(pixel(x, y), 1 + x * 3);
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function floors() {
  return Object.fromEntries(SUITES.map(({ script }) => [script, { tests: 10, pass: 9 }]));
}

export function steps() {
  return EXPECTED_STEPS.map((label) => ({ label, command: `run ${label}` }));
}

export function stepLog(label, body = "done") {
  return `$ run ${label}\n${body}\n`;
}

export function suiteLog({ label = "test", tests = 10, pass = 9, fail = 0, skipped = 1 } = {}) {
  return [
    `$ run ${label}`,
    "✔ a test (1.2ms)",
    `ℹ tests ${tests}`,
    "ℹ suites 0",
    `ℹ pass ${pass}`,
    `ℹ fail ${fail}`,
    "ℹ cancelled 0",
    `ℹ skipped ${skipped}`,
    "ℹ todo 0",
    "ℹ duration_ms 12.5",
    "",
  ].join("\n");
}

export const THROTTLE = { before: { core: 40, package: 90 }, after: { core: 40, package: 90 } };
const COOLED = { quietMs: 10000, limitMs: 180000, intervalMs: 1000, waitedMs: 12000 };
const measuredLog = (label, guards) => stepLog(label, `stack is ours\n${JSON.stringify({ stats: {}, thermalThrottle: Array(guards).fill(THROTTLE), throttled: false })}`);

export function latency(batchSamples = Array.from({ length: 20 }, (_, i) => 10 + i * 0.5)) {
  const loadAverage = { before: [1, 1, 1], after: [1, 1, 1] };
  const batch = { samples: batchSamples, warmupSamples: [30, 12, 11, 10.5, 10.2], loadAverage, cooldown: COOLED, thermalThrottle: THROTTLE, discardedAttempts: [] };
  const batches = Array(5).fill(batch);
  const samples = batches.flatMap((item) => item.samples);
  return JSON.stringify({
    route: "accountExport",
    method: "GET",
    path: "/api/account/export",
    signedIn: true,
    unit: "ms",
    count: samples.length,
    warmup: 25,
    warmupSamples: batches.flatMap((item) => item.warmupSamples),
    samples,
    stats: latencyStats(samples),
    loadAverage,
    cores: 32,
    batches,
    throttled: false,
    target: "next dev on the lab stack, not a production build",
    measuredAt: "2026-12-19T09:59:30.000Z",
  });
}

export function services() {
  const signingKey = { kid: `lab-${RUN_ID}`, x: "x".repeat(43), y: "y".repeat(43) };
  const bodies = {
    health: { ok: true },
    jwks: { keys: [{ kty: "EC", crv: "P-256", ...signingKey, alg: "ES256", use: "sig" }] },
    methods: { methods: ["google"] },
    meSignedOut: { error: "unauthorized" },
    emailCodeNotConfigured: { error: "not_configured" },
  };
  return {
    "worker/summary.json": JSON.stringify({
      origin: `http://127.0.0.1:${WORKER_PORT}`,
      vars: { JWT_ISSUER: `http://127.0.0.1:${WORKER_PORT}`, WEB_ORIGIN: `http://127.0.0.1:${PORTS.web}` },
      signingKey,
      cases: WORKER_CASES.map((item) => ({ ...item, body: bodies[item.name] })),
      stopped: true,
      problems: [],
    }),
    "worker/wrangler.log": "[wrangler:info] Ready on http://127.0.0.1:43187\n",
    "catalog/summary.json": JSON.stringify({
      container: CATALOG_CONTAINER,
      snapshot: CATALOG.snapshot,
      commands: CATALOG_COMMANDS.map((item) => ({ ...item, exit: 0, seconds: 1 })),
      published: 100,
      leftoverDatabases: [],
    }),
  };
}

export const APK = { sha256: "a".repeat(64), bytes: 60000000 };
export const INSTALLED = { sha256: APK.sha256, path: "/data/app/~~x==/com.clubedojogo.mobile.next-y==/base.apk" };
export const PORTS = { api: 54381, db: 54382, mail: 54384, web: 43122 };
export const WORKER_PORT = 43187;
const DEVICE = { serial: "emulator-5584", avd: "clube-a16" };

export function android(batchSamples = [900, 910]) {
  const loadAverage = { before: [1, 1, 1], after: [1, 1, 1] };
  const batches = Array(5).fill({ samples: batchSamples, warmupSamples: [1500], loadAverage, cooldown: COOLED, thermalThrottle: THROTTLE, discardedAttempts: [] });
  const samples = batches.flatMap((batch) => batch.samples);
  return {
    "android/build.json": JSON.stringify({
      revision: HEAD,
      prebuild: "skipped",
      seconds: 90,
      apk: APK,
      settings: {
        APP_VARIANT: "development",
        EXPO_LOCAL_HTTP: "1",
        EXPO_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORTS.api}`,
        EXPO_PUBLIC_API_BASE_URL: `http://127.0.0.1:${PORTS.web}`,
        EXPO_PUBLIC_SITE_URL: `http://127.0.0.1:${PORTS.web}`,
      },
    }),
    "android/device.json": JSON.stringify({
      serial: "emulator-5584",
      avd: "clube-a16",
      appId: "com.clubedojogo.mobile.next",
      apk: APK,
      installed: INSTALLED,
      reversedPorts: [PORTS.api, PORTS.web],
    }),
    "android/startup.json": JSON.stringify({
      unit: "ms",
      count: samples.length,
      warmup: 5,
      warmupSamples: batches.flatMap((batch) => batch.warmupSamples),
      samples,
      stats: latencyStats(samples),
      loadAverage,
      cores: 32,
      measuredAt: "2026-12-19T10:03:00.000Z",
      batches,
      throttled: false,
      device: DEVICE,
      apk: APK,
      installed: INSTALLED,
      target: "release build on a headless x86_64 emulator, not a phone",
    }),
  };
}

const IOS = { binarySha256: "c".repeat(64), bundleSha256: "d".repeat(64) };
const IOS_DEVICE = { host: "mac", simulator: "clube-lab-test0001-ios", udid: "00000000-0000-0000-0000-000000000001", runtime: "iOS-27-2", appId: "com.clubedojogo.mobile.next" };

export function ios() {
  return {
    "ios/build.json": JSON.stringify({
      revision: HEAD,
      host: "mac",
      bundleId: IOS_DEVICE.appId,
      seconds: 240,
      ...IOS,
      entitlements: { "application-identifier": `F8U78ZN84J.${IOS_DEVICE.appId}`, "keychain-access-groups": [`F8U78ZN84J.${IOS_DEVICE.appId}`] },
      settings: {
        APP_VARIANT: "development",
        EXPO_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORTS.api}`,
        EXPO_PUBLIC_API_BASE_URL: `http://127.0.0.1:${PORTS.web}`,
        EXPO_PUBLIC_SITE_URL: `http://127.0.0.1:${PORTS.web}`,
      },
    }),
    "ios/device.json": JSON.stringify({ ...IOS_DEVICE, installed: IOS, forwardedPorts: [PORTS.api, PORTS.web] }),
  };
}

export function hop4Log(clubName) {
  return [
    `Running on ${IOS_DEVICE.simulator} - iOS 27.2 - ${IOS_DEVICE.udid}`,
    " > Flow hop4",
    'Launch app "com.clubedojogo.mobile.next" with clear state and clear keychain... COMPLETED',
    'Assert that "Esqueci minha senha" is not visible... COMPLETED',
    `Assert that "${clubName}" is visible... COMPLETED`,
    'Assert that "Início" is visible... COMPLETED',
    "Take screenshot hop4... COMPLETED",
    "maestro exit 0",
    "",
  ].join("\n");
}

export function flow() {
  const token = "A".repeat(43);
  const code = "ABCD-EFGH";
  const startedAt = "2026-12-19T10:00:00.000Z";
  const owner = { id: "11111111-1111-4111-8111-111111111111", email: `e2e-${RUN_ID}-dona-x@local.test` };
  const guest = { id: "22222222-2222-4222-8222-222222222222", email: `e2e-${RUN_ID}-convidado-y@local.test` };
  const club = { id: "33333333-3333-4333-8333-333333333333", name: "Clube Lab x", slug: "clube-lab-x" };
  return {
    "flow/hop1.json": JSON.stringify({
      runId: RUN_ID,
      startedAt,
      owner,
      club: { name: club.name, slug: club.slug },
      invite: { link: `http://127.0.0.1:43122/convite/${token}`, token, code },
      screenshot: "hop1.png",
    }),
    "flow/hop2.json": JSON.stringify({
      account: guest,
      request: { method: "GET", path: `/api/invites/${token}` },
      status: 200,
      body: { club: { name: club.name, slug: club.slug }, member_count: 1, members: [], inviter: null, expires_at: null, membership: null, requires_email: false },
    }),
    "flow/hop3.json": JSON.stringify({
      account: guest,
      code,
      expectedClubName: club.name,
      surface: "android",
      device: { serial: "emulator-5584", avd: "clube-a16", release: "16", appId: "com.clubedojogo.mobile.next" },
      apk: APK,
      installed: INSTALLED,
      confirmation: `Você entrou em ${club.name}`,
      landedOn: club.name,
      screenshot: "hop3.png",
    }),
    "flow/hop4.json": JSON.stringify({ account: guest, expectedClubName: club.name, surface: "ios", device: IOS_DEVICE, build: IOS, installed: IOS, screenshot: "hop4.png" }),
    "flow/hop4.log": hop4Log(club.name),
    "flow/state.json": JSON.stringify({
      container: DB_CONTAINER,
      queriedAt: "2026-12-19T10:02:00.000Z",
      club: { ...club, created_by: owner.id, created_at: "2026-12-19T10:00:05.000Z" },
      invites: [
        {
          club_id: club.id,
          token_hash: sha256(token),
          code_hash: sha256(code.replace("-", "")),
          uses: 1,
          max_uses: 1,
          revoked_at: null,
        },
      ],
      memberships: [
        { user_id: owner.id, role: "owner", status: "active", joined_at: "2026-12-19T10:00:05.000Z" },
        { user_id: guest.id, role: "member", status: "active", joined_at: "2026-12-19T10:01:00.000Z" },
      ],
    }),
  };
}

const CONTRACT_TOKEN = "C".repeat(43);
const CONTRACT_BODIES = {
  health: { status: "ok", catalogConfigured: true, billingEnabled: false },
  healthReady: { status: "ready" },
  inviteCreate: { url: `http://127.0.0.1:43122/convite/${CONTRACT_TOKEN}` },
  invitePreview: { club: { name: `Contrato ${RUN_ID}`, slug: `contrato-${RUN_ID}` }, member_count: 1, members: [], inviter: null, expires_at: null, membership: null, requires_email: false },
  inviteAccept: { slug: `contrato-${RUN_ID}` },
};
const CONTRACT_PATHS = {
  health: "/api/health",
  healthReady: "/api/health/ready",
  inviteCreateSignedOut: "/api/clubs/33333333-3333-4333-8333-333333333333/invites",
  inviteCreate: "/api/clubs/33333333-3333-4333-8333-333333333333/invites",
  invitePreviewMalformed: "/api/invites/not-a-token",
};

export function contract() {
  const cases = CONTRACT_CASES.map((item) => ({
    ...item,
    method: "GET",
    path: CONTRACT_PATHS[item.name] ?? `/api/invites/${CONTRACT_TOKEN}`,
    body: CONTRACT_BODIES[item.name] ?? { error: "Não autorizado." },
  }));
  const files = {
    "contract/summary.json": JSON.stringify({
      cases: cases.map(({ name, key, method, path, status }) => ({ name, key, method, path, status })),
      typecheck: true,
      problems: [],
    }),
    "contract/typecheck/check.ts": ['import type { ApiResponse } from "x";', ...cases.map(declaration)].join("\n") + "\n",
  };
  cases.forEach((item, index) => (files[`contract/${String(index + 1).padStart(2, "0")}-${item.name}.json`] = JSON.stringify(item, null, 2)));
  return files;
}

export const REPORT = `# Lab run ${RUN_ID}\n\nRevision: \`. ${HEAD}\`.\n`;

export function goodEvidence() {
  const files = {
    "verdict.txt": "FAIL\n",
    "revisions.txt": `. ${HEAD}\n`,
    "steps.txt": EXPECTED_STEPS.map((label) => `PASS ${label}`).join("\n") + "\n",
    "machine.json": JSON.stringify({ runId: RUN_ID, startedAt: "2026-12-19T09:59:00.000Z", cores: 32, lab: { ports: PORTS, workerPort: WORKER_PORT } }),
    "latency.json": latency(),
    "report.md": REPORT,
    "report.log": "Wrote report.md\n",
    "timings.txt": [...EXPECTED_STEPS.map((label) => `${label} 1`), `total ${EXPECTED_STEPS.length}`].join("\n") + "\n",
    "flow/hop1.png": png(400, 300),
    "flow/hop3.png": png(400, 300, (x, y) => [y % 256, x % 256, 64]),
    "flow/hop4.png": png(400, 300, (x, y) => [(x + y) % 256, 32, y % 256]),
    ...flow(),
    ...contract(),
    ...android(),
    ...ios(),
    ...services(),
  };
  for (const label of EXPECTED_STEPS) files[`${label}.log`] = stepLog(label);
  files["latency.log"] = measuredLog("latency", 5);
  files["startup.log"] = measuredLog("startup", 5);
  for (const { label } of SUITES) files[`${label}.log`] = suiteLog({ label });
  return files;
}

export function context(overrides = {}) {
  return {
    head: HEAD,
    porcelain: "",
    dbContainer: DB_CONTAINER,
    catalogContainer: CATALOG_CONTAINER,
    floors: floors(),
    steps: steps(),
    typecheck: { ok: true, failing: [] },
    pending: true,
    ...overrides,
  };
}

export function finished(files) {
  return {
    ...files,
    "verdict.txt": "PASS\n",
    "quality.json": JSON.stringify(audit(files, context())),
    "report.md": `${REPORT}\nOverall: PASS\n`,
  };
}
