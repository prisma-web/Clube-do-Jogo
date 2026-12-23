import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SUITES, latencyStats, parseSuiteCounts } from "./audit/gates.mjs";

function discards({ batches }) {
  const medians = batches.flatMap((batch) => batch.discardedAttempts.map(({ samples }) => latencyStats(samples).median));
  return `Attempts discarded for throttling: ${medians.length}${medians.length ? `, with medians ${medians.join(", ")}` : ""}.`;
}

const folder = process.argv[2];
if (!folder) throw Error("Usage: node lab/report.mjs <evidence folder>");
const read = (path) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), "utf8") : null);
const json = (path) => {
  const raw = read(path);
  return raw === null ? null : JSON.parse(raw);
};

function section(title, build) {
  try {
    return [`## ${title}`, "", ...build(), ""];
  } catch (error) {
    return [`## ${title}`, "", `Not recorded: ${error.message}`, ""];
  }
}

const machine = json("machine.json") ?? {};
const timings = Object.fromEntries((read("timings.txt") ?? "").trim().split("\n").filter(Boolean).map((line) => line.split(" ")));
const steps = (read("steps.txt") ?? "").trim().split("\n").filter(Boolean);

const out = [
  `# Lab run ${machine.runId ?? "unknown"}`,
  "",
  `Revision: \`${(read("revisions.txt") ?? "not recorded").trim()}\`. Machine: ${machine.host}, ${machine.platform} ${machine.release}, ${machine.cores} cores, load ${machine.loadAverage?.map((value) => value.toFixed(2)).join(" ")} at start, Node ${machine.node}, Docker ${machine.docker}. Lab project \`${machine.lab?.projectId}\`.`,
  "",
  "The audit (`quality.json`, `npm run lab:audit -- <folder>`) recomputes every claim below from the raw files. This report is a summary and the audit never reads it.",
  "",
  ...section("Steps", () => [
    "| Step | Result | Seconds |",
    "| --- | --- | --- |",
    ...steps.map((line) => {
      const [result, label] = line.split(" ");
      return `| ${label} | ${result} | ${timings[label] ?? ""} |`;
    }),
    "",
    `Total: ${timings.total ?? "?"} s.`,
  ]),
  ...section("Suites", () => [
    "| Suite | Tests | Pass | Fail | Skipped |",
    "| --- | --- | --- | --- | --- |",
    ...SUITES.map(({ label, script }) => {
      const raw = read(`${label}.log`);
      if (raw === null) return `| ${script} | not run | | | |`;
      const counts = parseSuiteCounts(raw);
      return `| ${script} | ${counts.tests} | ${counts.pass} | ${counts.fail} | ${counts.skipped} |`;
    }),
  ]),
  ...section("Contract", () => {
    const summary = json("contract/summary.json");
    if (!summary) throw Error("contract/summary.json is missing");
    return [
      "Each response body is type-checked by `tsc` against its entry in `packages/data/src/api-contracts.ts` (`contract/typecheck/check.ts`).",
      "",
      ...summary.cases.map((item) => `- \`${item.method} ${item.path.replace(/[A-Za-z0-9_-]{43}/, "<token>")}\` (${item.key}): ${item.status}`),
      "",
      `Type check: ${summary.typecheck ? "every response matches" : "FAILED"}.`,
    ];
  }),
  ...section("Latency", () => {
    const latency = json("latency.json");
    if (!latency) throw Error("latency.json is missing");
    const { stats } = latency;
    return [
      `Signed-in \`${latency.method} ${latency.path}\` (${latency.route}), ${latency.count} sequential samples in ${latency.batches.length} batches, ${latency.warmup} warm-up, in ${latency.unit}: min ${stats.min}, p25 ${stats.p25}, median ${stats.median}, p95 ${stats.p95}, max ${stats.max}, mean ${stats.mean}. Compare runs by p25.`,
      `Batch medians: ${latency.batches.map((batch) => latencyStats(batch.samples).median).join(", ")}. Load average ${latency.loadAverage.before.join(" ")} before and ${latency.loadAverage.after.join(" ")} after, ${latency.cores} cores${latency.throttled ? ", THROTTLED" : ""}. ${discards(latency)}`,
      `This measures ${latency.target}.`,
    ];
  }),
  ...section("Worker and catalog", () => {
    const worker = json("worker/summary.json");
    const catalog = json("catalog/summary.json");
    if (!worker || !catalog) throw Error("the Worker or the catalog summary is missing");
    return [
      `Worker (${worker.runtime}): ${worker.cases.map((item) => `\`${item.method} ${item.path}\` ${item.status}`).join(", ")}. Its JWKS is the public half of the key this run generated (\`${worker.signingKey.kid}\`).`,
      `Catalog worker in \`${catalog.container}\`: ${catalog.commands.map((command) => `${command.name} exit ${command.exit}`).join(", ")}; ${catalog.published} published games after importing \`${catalog.snapshot}\`.`,
    ];
  }),
  ...section("iOS", () => {
    const build = json("ios/build.json");
    if (!build) throw Error("the iOS build record is missing");
    return [`\`${build.app}\` (${build.bundleId}) built on ${build.host} with ${build.xcode} from \`${build.revision}\` in ${build.seconds} s. ${build.variant}.`];
  }),
  ...section("Android", () => {
    const build = json("android/build.json");
    const startup = json("android/startup.json");
    if (!build || !startup) throw Error("the build or the cold-start measurement is missing");
    const { stats } = startup;
    return [
      `APK \`${build.apk.sha256}\` (${build.apk.bytes} bytes) built from \`${build.revision}\` in ${build.seconds} s, native project generation ${build.prebuild}. ${build.variant}.`,
      `Cold start, ${startup.count} samples in ${startup.batches.length} batches, ${startup.warmup} warm-up, in ${startup.unit}: min ${stats.min}, median ${stats.median}, p95 ${stats.p95}, max ${stats.max}, mean ${stats.mean}.`,
      `Batch medians: ${startup.batches.map((batch) => latencyStats(batch.samples).median).join(", ")}${startup.throttled ? ", THROTTLED" : ""}. ${discards(startup)}`,
      `This measures a ${startup.target}.`,
    ];
  }),
  ...section("Flow", () => {
    const hop1 = json("flow/hop1.json");
    const hop2 = json("flow/hop2.json");
    const hop3 = json("flow/hop3.json");
    const state = json("flow/state.json");
    const hop4 = json("flow/hop4.json");
    if (!hop1 || !hop2 || !hop3 || !hop4 || !state) throw Error("a hop artifact is missing");
    const guest = state.memberships.find((row) => row.user_id === hop2.account.id);
    return [
      `1. Web: ${hop1.owner.email} created \`${hop1.club.slug}\` and an invite with code \`${hop1.invite.code}\` (\`flow/hop1.png\`).`,
      `2. API: ${hop2.account.email} previewed the token read from hop 1: ${hop2.status}, club "${hop2.body.club.name}", ${hop2.body.member_count} member.`,
      `3. Android app (${hop3.device.appId} on ${hop3.device.avd}, Android ${hop3.device.release}, APK ${hop3.apk.sha256.slice(0, 12)}): the same account signed in, typed hop 1's code, expected "${hop3.expectedClubName}" from hop 2 and the app answered "${hop3.confirmation}" (\`flow/hop3.png\`).`,
      `4. iOS app (${hop4.device.appId} on simulator ${hop4.device.simulator}, ${hop4.device.runtime}, on ${hop4.device.host}, JavaScript ${hop4.build.bundleSha256.slice(0, 12)}): the same account signed in and the app listed "${hop4.expectedClubName}", the club joined on Android (\`flow/hop4.png\`).`,
      `5. State from \`${state.container}\`: ${state.memberships.length} memberships, the second account is ${guest ? `${guest.role} ${guest.status} since ${guest.joined_at}` : "absent"}.`,
    ];
  }),
  "## Not covered",
  "",
  "The catalog studio, sign-in through the Worker (it needs Google or a mail provider), the existing `test:e2e` suite (it needs a catalog snapshot the repository does not carry), `test:web`, and the production build. Latency is `next dev`, not production, and the apps run on an emulator and a simulator, not on phones.",
];
writeFileSync(join(folder, "report.md"), out.join("\n") + "\n");
console.log(`Wrote ${join(folder, "report.md")}`);
