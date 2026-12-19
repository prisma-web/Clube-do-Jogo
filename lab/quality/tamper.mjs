import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2] && resolve(process.argv[2]);
if (!source || !existsSync(join(source, "verdict.txt"))) {
  console.error("Usage: node lab/quality/tamper.mjs <passing evidence folder>");
  process.exit(2);
}
const auditScript = fileURLToPath(new URL("../audit/audit.mjs", import.meta.url));
const out = join(dirname(source), "tamper", basename(source));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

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
      editJson(dir, "contract/05-invitePreview.json", (value) => (value.body.memberCount = String(value.body.memberCount)));
      return "invitePreview memberCount turned into a string after tsc ran";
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
