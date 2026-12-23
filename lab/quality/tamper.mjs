import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { declaration } from "../contract/typecheck.mjs";
import { png } from "./fixture.mjs";

const source = process.argv[2] && resolve(process.argv[2]);
if (!source || !existsSync(join(source, "verdict.txt"))) {
  console.error("Usage: node lab/quality/tamper.mjs <passing evidence folder>");
  process.exit(2);
}
const auditScript = fileURLToPath(new URL("../audit/audit.mjs", import.meta.url));
const out = join(dirname(source), "tamper", basename(source));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const logThrottle = (dir, log, guards) =>
  editText(dir, log, (text) => {
    const rows = text.trimEnd().split("\n");
    const last = { ...JSON.parse(rows.pop()), thermalThrottle: guards.map((guard) => guard.thermalThrottle) };
    return [...rows, JSON.stringify(last), ""].join("\n");
  });
const editText = (dir, path, change) => writeFileSync(join(dir, path), change(readFileSync(join(dir, path), "utf8")));
const editJson = (dir, path, change) =>
  editText(dir, path, (raw) => {
    const value = JSON.parse(raw);
    change(value);
    return JSON.stringify(value, null, 2) + "\n";
  });
const otherCode = (code) => {
  const swapped = [...code.replace("-", "")].reverse().join("");
  const next = swapped === code.replace("-", "") ? swapped.slice(0, 7) + (swapped[7] === "0" ? "1" : "0") : swapped;
  return `${next.slice(0, 4)}-${next.slice(4)}`;
};

const cases = [
  { name: "untouched copy", gate: null, change: () => "no change" },
  {
    name: "different revision",
    gate: "revisions",
    change: (dir) => {
      editText(dir, "revisions.txt", (raw) => raw.replace(/[0-9a-f]{40}/, (sha) => [...sha].reverse().join("")));
      return "revisions.txt names another commit";
    },
  },
  {
    name: "removed PASS line",
    gate: "steps",
    change: (dir) => {
      editText(dir, "steps.txt", (raw) => raw.replace("PASS contract\n", ""));
      return 'removed "PASS contract" from steps.txt';
    },
  },
  {
    name: "lowered suite count",
    gate: "tests",
    change: (dir) => {
      let note = "";
      editText(dir, "test-domain.log", (raw) =>
        raw.replace(/^(ℹ|#) (tests|pass) (\d+)$/gm, (_, mark, name, count) => {
          note += `${name} ${count}→${Number(count) - 1} `;
          return `${mark} ${name} ${Number(count) - 1}`;
        }),
      );
      return `test-domain.log ${note.trim()}`;
    },
  },
  {
    name: "edited latency sample",
    gate: "measurements",
    change: (dir) => {
      let note = "";
      editJson(dir, "latency.json", (value) => {
        note = `samples[0] ${value.samples[0]}→${value.samples[0] - 10}`;
        value.samples[0] -= 10;
      });
      return note;
    },
  },
  {
    name: "edited cold start sample",
    gate: "measurements",
    change: (dir) => {
      let note = "";
      editJson(dir, "android/startup.json", (value) => {
        note = `startup samples[0] ${value.samples[0]}→${value.samples[0] - 100}`;
        value.samples[0] -= 100;
      });
      return note;
    },
  },
  {
    name: "Worker with the production issuer",
    gate: "services",
    change: (dir) => {
      editJson(dir, "worker/summary.json", (value) => (value.vars.JWT_ISSUER = "https://clubedojogo-api.prismasoft.net"));
      return "worker/summary.json says the Worker ran with the production issuer";
    },
  },
  {
    name: "catalog with one game",
    gate: "services",
    change: (dir) => {
      editJson(dir, "catalog/summary.json", (value) => (value.published = 1));
      return "catalog/summary.json published turned into 1";
    },
  },
  {
    name: "Maestro log cut to two lines",
    gate: "flow",
    change: (dir) => {
      editText(dir, "flow/hop4.log", (raw) => raw.split("\n").filter((line) => /is visible\.\.\. COMPLETED$|^maestro exit/.test(line) && !line.includes("Início") && !line.includes("senha")).join("\n") + "\n");
      return "hop4.log reduced to the club assertion and the exit line";
    },
  },
  {
    name: "another app installed on the simulator",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "flow/hop4.json", (value) => (value.installed.bundleSha256 = [...value.installed.bundleSha256].reverse().join("")));
      return "hop4.json says the simulator had another JavaScript bundle installed";
    },
  },
  {
    name: "simulator ports that lead nowhere",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "ios/device.json", (value) => (value.forwardedPorts = ["bogus", 0]));
      return 'ios/device.json forwardedPorts turned into ["bogus", 0]';
    },
  },
  {
    name: "another APK installed on the emulator",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "flow/hop3.json", (value) => (value.installed.sha256 = [...value.installed.sha256].reverse().join("")));
      return "hop3.json says the emulator had another APK installed than the one built";
    },
  },
  {
    name: "ports that lead nowhere",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "android/device.json", (value) => (value.reversedPorts = ["bogus", 0]));
      return 'device.json reversedPorts turned into ["bogus", 0]';
    },
  },
  {
    name: "cold start on another device",
    gate: "measurements",
    change: (dir) => {
      editJson(dir, "android/startup.json", (value) => (value.device.serial = "emulator-5554"));
      return "startup.json says it measured emulator-5554";
    },
  },
  {
    name: "another APK on the device",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "android/device.json", (value) => (value.apk.sha256 = [...value.apk.sha256].reverse().join("")));
      return "device.json names another APK than the one built";
    },
  },
  {
    name: "iOS hop on another build",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "flow/hop4.json", (value) => (value.build.bundleSha256 = [...value.build.bundleSha256].reverse().join("")));
      return "hop4.json names another JavaScript bundle than the one built";
    },
  },
  {
    name: "iOS assertion failed in the log",
    gate: "flow",
    change: (dir) => {
      editText(dir, "flow/hop4.log", (raw) => raw.replace(/^(Assert that ".*" is visible\.\.\. )COMPLETED$/m, "$1FAILED"));
      return "hop4.log says an assertion failed while hop4.json stands";
    },
  },
  {
    name: "catalog command failed",
    gate: "services",
    change: (dir) => {
      editJson(dir, "catalog/summary.json", (value) => (value.commands[2].exit = 1));
      return "catalog/summary.json says the worker suite exited 1";
    },
  },
  {
    name: "edited contract response",
    gate: "contract",
    change: (dir) => {
      editJson(dir, "contract/05-invitePreview.json", (value) => (value.body.member_count = String(value.body.member_count)));
      return "invitePreview member_count turned into a string after tsc ran";
    },
  },
  {
    name: "swapped invite code",
    gate: "flow",
    change: (dir) => {
      let note = "";
      editJson(dir, "flow/hop1.json", (value) => {
        const swapped = otherCode(value.invite.code);
        note = `hop1 code ${value.invite.code}→${swapped}`;
        value.invite.code = swapped;
      });
      return note;
    },
  },
  {
    name: "truncated screenshot",
    gate: "artifacts",
    change: (dir) => {
      const data = readFileSync(join(dir, "flow/hop3.png"));
      writeFileSync(join(dir, "flow/hop3.png"), data.subarray(0, Math.floor(data.length / 2)));
      return `hop3.png cut from ${data.length} to ${Math.floor(data.length / 2)} bytes`;
    },
  },
  {
    name: "membership row removed",
    gate: "flow",
    change: (dir) => {
      let note = "";
      editJson(dir, "flow/state.json", (value) => {
        const guest = JSON.parse(readFileSync(join(dir, "flow/hop2.json"), "utf8")).account.id;
        value.memberships = value.memberships.filter((row) => row.user_id !== guest);
        note = `removed ${guest} from state.json memberships`;
      });
      return note;
    },
  },
  {
    name: "contract response rewritten together with the file tsc checked",
    gate: "contract",
    change: (dir) => {
      const path = "contract/05-invitePreview.json";
      const before = declaration(JSON.parse(readFileSync(join(dir, path), "utf8")));
      editJson(dir, path, (value) => (value.body = { completely: "broken", member_count: "not-a-number" }));
      const after = declaration(JSON.parse(readFileSync(join(dir, path), "utf8")));
      editText(dir, "contract/typecheck/check.ts", (raw) => raw.replace(before, after));
      return "invitePreview body replaced and its line in check.ts rewritten to match";
    },
  },
  {
    name: "health not ready",
    gate: "contract",
    change: (dir) => {
      const path = "contract/02-healthReady.json";
      const before = declaration(JSON.parse(readFileSync(join(dir, path), "utf8")));
      editJson(dir, path, (value) => (value.body.status = "unavailable"));
      editText(dir, "contract/typecheck/check.ts", (raw) => raw.replace(before, declaration(JSON.parse(readFileSync(join(dir, path), "utf8")))));
      return 'health/ready body says "unavailable", which its type allows';
    },
  },
  {
    name: "same screenshot twice",
    gate: "artifacts",
    change: (dir) => {
      copyFileSync(join(dir, "flow/hop1.png"), join(dir, "flow/hop3.png"));
      return "hop1.png copied over hop3.png";
    },
  },
  {
    name: "blank screenshot with one dot",
    gate: "artifacts",
    change: (dir) => {
      writeFileSync(join(dir, "flow/hop3.png"), png(400, 300, (x, y) => (x + y ? [255, 255, 255] : [0, 0, 0])));
      return "hop3.png replaced by a white image with one black pixel";
    },
  },
  {
    name: "flow backdated",
    gate: "flow",
    change: (dir) => {
      const day = JSON.parse(readFileSync(join(dir, "flow/hop1.json"), "utf8")).startedAt.slice(0, 10);
      for (const path of ["flow/hop1.json", "flow/state.json"]) editText(dir, path, (raw) => raw.replaceAll(day, "2020-01-01"));
      return `every ${day} in hop1.json and state.json turned into 2020-01-01`;
    },
  },
  {
    name: "one suite log copied over another",
    gate: "steps",
    change: (dir) => {
      copyFileSync(join(dir, "test-domain.log"), join(dir, "test-lint.log"));
      return "test-domain.log copied over test-lint.log";
    },
  },
  {
    name: "step log deleted",
    gate: "steps",
    change: (dir) => {
      rmSync(join(dir, "state.log"));
      return "state.log removed";
    },
  },
  {
    name: "latency of another route",
    gate: "measurements",
    change: (dir) => {
      editJson(dir, "latency.json", (value) => (value.route = "health"));
      return 'latency.json route turned into "health"';
    },
  },
  {
    name: "throttle counter moved",
    gate: "measurements",
    change: (dir) => {
      let note = "";
      editJson(dir, "latency.json", (value) => {
        const { after } = value.batches[0].thermalThrottle;
        note = `batch 1 thermalThrottle.after.package ${after.package}→${after.package + 1} in the record and the log, throttled left false`;
        after.package += 1;
        logThrottle(dir, "latency.log", value.batches);
      });
      return note;
    },
  },
  {
    name: "cooldown skipped",
    gate: "measurements",
    change: (dir) => {
      editJson(dir, "latency.json", (value) => delete value.batches[0].cooldown);
      return "latency.json without its first batch's cooldown";
    },
  },
  {
    name: "throttled attempt hidden",
    gate: "measurements",
    change: (dir) => {
      editText(dir, "latency.log", (text) => text.replace("\n", '\nAttempt 1 was throttled: {"before":{"core":0,"package":0},"after":{"core":0,"package":1}}\n'));
      return "latency.log reports a throttled attempt that latency.json does not list";
    },
  },
  {
    name: "cold start throttled",
    gate: "measurements",
    change: (dir) => {
      let note = "";
      editJson(dir, "android/startup.json", (value) => {
        const { after } = value.batches[0].thermalThrottle;
        note = `startup batch 1 thermalThrottle.after.core ${after.core}→${after.core + 1} in the record and the log, throttled left false`;
        after.core += 1;
        logThrottle(dir, "startup.log", value.batches);
      });
      return note;
    },
  },
  {
    name: "iOS app with an associated domain",
    gate: "flow",
    change: (dir) => {
      editJson(dir, "ios/build.json", (value) => (value.entitlements["com.apple.developer.associated-domains"] = ["webcredentials:clubedojogo.prismasoft.net"]));
      return "ios/build.json carries associated-domains";
    },
  },
  {
    name: "report gutted",
    gate: "verdict",
    change: (dir) => {
      writeFileSync(join(dir, "report.md"), "Overall: PASS\n");
      return "report.md reduced to its last line";
    },
  },
  {
    name: "report contradicts verdict",
    gate: "verdict",
    change: (dir) => {
      editText(dir, "report.md", (raw) => raw.replace(/Overall: PASS\n$/, "Overall: FAIL\n"));
      return "report.md ends in Overall: FAIL while verdict.txt says PASS";
    },
  },
];

const rows = [];
for (const [index, item] of cases.entries()) {
  const dir = join(out, `${index}-${item.name.replaceAll(" ", "-")}`);
  cpSync(source, dir, { recursive: true });
  const change = item.change(dir);
  const run = spawnSync(process.execPath, [auditScript, dir], { encoding: "utf8" });
  const output = JSON.parse(run.stdout);
  const failed = output.results.filter((result) => result.status !== "pass");
  const ok = item.gate === null ? run.status === 0 && output.status === "pass" : run.status !== 0 && failed.some((result) => result.gate === item.gate);
  rows.push({
    case: item.name,
    change,
    expected: item.gate ? `rejected by ${item.gate}` : "passes",
    exit: run.status,
    failedGates: failed.map((result) => result.gate),
    reasons: failed.map((result) => `${result.gate}: ${result.reason}`),
    ok,
  });
}

const table = [
  "| Case | Change | Expected | Audit exit | Failed gates | Result |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows.map((row) => `| ${row.case} | ${row.change} | ${row.expected} | ${row.exit} | ${row.failedGates.join(", ") || "none"} | ${row.ok ? "ok" : "WRONG"} |`),
].join("\n");
writeFileSync(join(out, "results.json"), JSON.stringify({ source, rows }, null, 2) + "\n");
writeFileSync(join(out, "results.md"), `# Tampered copies of ${basename(source)}\n\n${table}\n`);
console.log(table);
for (const row of rows) for (const reason of row.reasons) console.log(`  ${row.case} → ${reason}`);
console.log(`\nCopies and results in ${out}`);
process.exit(rows.every((row) => row.ok) ? 0 : 1);
