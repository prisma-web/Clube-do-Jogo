import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { CATALOG_COMMANDS, CONTRACT_CASES, EXPECTED_STEPS, SUITES, WORKER_CASES, audit, latencyStats } from "../audit/gates.mjs";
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

export function suiteLog({ tests = 10, pass = 9, fail = 0, skipped = 1 } = {}) {
  return [
    "> some suite",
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

export function latency(samples = Array.from({ length: 20 }, (_, i) => 10 + i * 0.5)) {
  return JSON.stringify({
    route: "accountExport",
    unit: "ms",
    count: samples.length,
    warmup: 5,
    samples,
    stats: latencyStats(samples),
    loadAverage: { before: [1, 1, 1], after: [1, 1, 1] },
    cores: 32,
    throttled: false,
    target: "next dev on the lab stack, not a production build",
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
    "worker/summary.json": JSON.stringify({ signingKey, cases: WORKER_CASES.map((item) => ({ ...item, body: bodies[item.name] })), stopped: true, problems: [] }),
    "catalog/summary.json": JSON.stringify({
      container: CATALOG_CONTAINER,
      commands: CATALOG_COMMANDS.map((name) => ({ name, exit: 0, seconds: 1 })),
      published: 100,
      leftoverDatabases: [],
    }),
  };
}

export const APK = { sha256: "a".repeat(64), bytes: 60000000 };

export function android(samples = Array.from({ length: 10 }, (_, i) => 900 + i * 10)) {
  return {
    "android/build.json": JSON.stringify({ revision: HEAD, prebuild: "skipped", seconds: 90, apk: APK }),
    "android/device.json": JSON.stringify({
      serial: "emulator-5584",
      avd: "clube-a16",
      appId: "com.clubedojogo.mobile.next",
      apk: APK,
      reversedPorts: [54381, 43122],
    }),
    "android/startup.json": JSON.stringify({
      unit: "ms",
      count: samples.length,
      warmup: 5,
      samples,
      stats: latencyStats(samples),
      loadAverage: { before: [1, 1, 1], after: [1, 1, 1] },
      cores: 32,
      thermalStatus: { before: 0, after: 0 },
      throttled: false,
      apk: APK,
      target: "release build on a headless x86_64 emulator, not a phone",
    }),
  };
}

const IOS = { binarySha256: "c".repeat(64), bundleSha256: "d".repeat(64) };
const IOS_DEVICE = { host: "mac", simulator: "clube-lab-test0001-ios", udid: "00000000-0000-0000-0000-000000000001", runtime: "iOS-27-2", appId: "com.clubedojogo.mobile.next" };

export function ios() {
  return {
    "ios/build.json": JSON.stringify({ revision: HEAD, host: "mac", bundleId: IOS_DEVICE.appId, seconds: 240, ...IOS }),
    "ios/device.json": JSON.stringify({ ...IOS_DEVICE, forwardedPorts: [54381, 43122] }),
  };
}

export function hop4Log(clubName) {
  return [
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
      body: { club: { name: club.name }, sender: "Dona", memberCount: 1 },
    }),
    "flow/hop3.json": JSON.stringify({
      account: guest,
      code,
      expectedClubName: club.name,
      surface: "android",
      device: { serial: "emulator-5584", avd: "clube-a16", release: "16", appId: "com.clubedojogo.mobile.next" },
      apk: APK,
      confirmation: `Você entrou em ${club.name}`,
      screenshot: "hop3.png",
    }),
    "flow/hop4.json": JSON.stringify({ account: guest, expectedClubName: club.name, surface: "ios", device: IOS_DEVICE, build: IOS, screenshot: "hop4.png" }),
    "flow/hop4.log": hop4Log(club.name),
    "flow/state.json": JSON.stringify({
      container: DB_CONTAINER,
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

const CONTRACT_BODIES = {
  health: { status: "ok", catalogConfigured: true, billingEnabled: false },
  healthReady: { status: "ready" },
  inviteCreate: { url: `http://127.0.0.1:43122/convite/${"C".repeat(43)}` },
  invitePreview: { club: { name: "Contrato x" }, sender: "Dona", memberCount: 1 },
  inviteAccept: { slug: "contrato-x" },
};

export function contract() {
  const cases = CONTRACT_CASES.map((item) => ({ ...item, method: "GET", path: "/api/x", body: CONTRACT_BODIES[item.name] ?? { error: "Não autorizado." } }));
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

export function goodEvidence() {
  const files = {
    "verdict.txt": "FAIL\n",
    "revisions.txt": `. ${HEAD}\n`,
    "steps.txt": EXPECTED_STEPS.map((label) => `PASS ${label}`).join("\n") + "\n",
    "machine.json": JSON.stringify({ runId: RUN_ID }),
    "latency.json": latency(),
    "report.md": "# Lab run\n",
    "flow/hop1.png": png(400, 300),
    "flow/hop3.png": png(400, 300),
    "flow/hop4.png": png(400, 300),
    ...flow(),
    ...contract(),
    ...android(),
    ...ios(),
    ...services(),
  };
  for (const { label } of SUITES) files[`${label}.log`] = suiteLog();
  return files;
}

export function context(overrides = {}) {
  return { head: HEAD, porcelain: "", dbContainer: DB_CONTAINER, catalogContainer: CATALOG_CONTAINER, floors: floors(), pending: true, ...overrides };
}

export function finished(files) {
  return {
    ...files,
    "verdict.txt": "PASS\n",
    "quality.json": JSON.stringify(audit(files, context())),
    "report.md": "# Lab run\n\nOverall: PASS\n",
  };
}
