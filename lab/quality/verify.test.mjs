import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { EXPECTED_STEPS } from "../audit/gates.mjs";
import { PASSED_THROUGH } from "../lib/lab.mjs";

const lab = fileURLToPath(new URL("..", import.meta.url));
const verify = join(lab, "verify.sh");
const runner = join(lab, "runner.sh");
const scratch = mkdtempSync(join(tmpdir(), "lab-verify-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;

function world(name, { steps = {}, report, audit, dirty, env = {} } = {}) {
  const base = join(scratch, name);
  const repo = join(base, "repo");
  const marks = join(base, "marks");
  execFileSync("mkdir", ["-p", repo, marks, join(base, "evidence")]);
  const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.email=lab@local.test", "-c", "user.name=lab", ...args]);
  git("init", "-q");
  writeFileSync(join(repo, "file.txt"), "one\n");
  git("add", "file.txt");
  git("commit", "-q", "-m", "one");
  if (dirty === "modified") writeFileSync(join(repo, "file.txt"), "two\n");
  if (dirty === "untracked") writeFileSync(join(repo, "new.txt"), "new\n");
  const command = (label) => (steps[label] ?? `echo ran > "$MARKS/${label}"`).replaceAll("$MARKS", marks).replaceAll("$REPO", repo);
  const rows = EXPECTED_STEPS.map((label) => `${label} ${command(label)}`);
  const table = [
    "lab_steps=(",
    ...rows.map((row) => `  ${quote(row)}`),
    ")",
    `lab_report=${quote(report ?? 'echo "# Lab run" > "$EVIDENCE/report.md"')}`,
    `lab_audit=${quote(audit ?? `echo '{"status":"pass","results":[]}'`)}`,
    "",
  ].join("\n");
  writeFileSync(join(base, "steps.sh"), table);
  const run = spawnSync("bash", [runner, repo, join(base, "steps.sh"), join(base, "evidence")], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  const folders = readdirSync(join(base, "evidence"));
  const evidence = folders.length === 1 ? join(base, "evidence", folders[0]) : null;
  const read = (path) => readFileSync(join(evidence, path), "utf8");
  return { run, folders, evidence, read, ran: (label) => existsSync(join(marks, label)), marks, base, command };
}

test("every step passing, a report and a passing audit end in PASS", () => {
  const { run, read } = world("green");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(read("verdict.txt"), "PASS\n");
  assert.deepEqual(read("steps.txt").trim().split("\n"), EXPECTED_STEPS.map((label) => `PASS ${label}`));
  assert.match(read("report.md"), /Overall: PASS\n$/);
  assert.match(read("revisions.txt"), /^\. [0-9a-f]{40}\n$/);
});

test("the verdict says FAIL while the steps run", () => {
  const { run, marks } = world("fail-first", { steps: { flow: 'cp "$EVIDENCE/verdict.txt" "$MARKS/during"' } });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(join(marks, "during"), "utf8"), "FAIL\n");
});

test("a failed reset launches nothing after it", () => {
  const { run, read, ran } = world("reset-fails", { steps: { reset: "exit 3" } });
  assert.notEqual(run.status, 0);
  const at = EXPECTED_STEPS.indexOf("reset");
  for (const label of EXPECTED_STEPS.slice(0, at)) assert.ok(ran(label), `${label} should have run`);
  for (const label of EXPECTED_STEPS.slice(at + 1)) assert.ok(!ran(label), `${label} ran after the failed reset`);
  assert.deepEqual(read("steps.txt").trim().split("\n").slice(at), ["FAIL reset", ...EXPECTED_STEPS.slice(at + 1).map((label) => `SKIP ${label}`)]);
  assert.equal(read("verdict.txt"), "FAIL\n");
});

test("each log starts with the command of its step", () => {
  const { read, command } = world("log-header");
  for (const label of EXPECTED_STEPS) assert.equal(read(`${label}.log`).split("\n")[0], `$ ${command(label)}`);
});

test("a shell start-up file or an exported function cannot turn a failing step into a pass", () => {
  const startup = join(scratch, "bash-env.sh");
  writeFileSync(startup, "false() { return 0; }\n");
  const cases = { "bash-env": { BASH_ENV: startup }, "exported-function": { "BASH_FUNC_false%%": "() { return 0; }" } };
  for (const [name, env] of Object.entries(cases)) {
    const { run, read } = world(name, { steps: { contract: "false" }, env });
    assert.notEqual(run.status, 0, name);
    assert.match(read("steps.txt"), /^FAIL contract$/m, name);
    assert.equal(read("verdict.txt"), "FAIL\n", name);
  }
});

test("variables of the caller's shell do not reach a step", () => {
  const { run, marks } = world("ambient", {
    steps: { flow: 'echo "${NODE_OPTIONS:-none} ${SUPABASE_ACCESS_TOKEN:-none} ${EVIDENCE:+evidence}" > "$MARKS/seen"' },
    env: { NODE_OPTIONS: "--require /tmp/hook.js", SUPABASE_ACCESS_TOKEN: "real" },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(join(marks, "seen"), "utf8"), "none none evidence\n");
});

test("the runner keeps every variable the lab passes to its services", () => {
  const kept = /^allowed=\((.*)\)$/m.exec(readFileSync(runner, "utf8"))[1].split(" ");
  for (const name of PASSED_THROUGH.filter((name) => !["EVIDENCE", "LAB_RUN_ID"].includes(name))) assert.ok(kept.includes(name), name);
});

test("a file edited while the run is going stops the next step", () => {
  const { run, read, ran } = world("edited-mid-run", { steps: { reset: 'echo two > "$REPO/file.txt"' } });
  assert.notEqual(run.status, 0);
  const at = EXPECTED_STEPS.indexOf("reset");
  assert.ok(!ran(EXPECTED_STEPS[at + 1]));
  assert.equal(read("steps.txt").trim().split("\n")[at + 1], `FAIL ${EXPECTED_STEPS[at + 1]}`);
  assert.match(read(`${EXPECTED_STEPS[at + 1]}.log`), /The checkout changed during the run/);
  assert.equal(read("verdict.txt"), "FAIL\n");
});

test("a broken report cannot leave PASS", () => {
  const { run, read } = world("report-fails", { report: "exit 1" });
  assert.notEqual(run.status, 0);
  assert.equal(read("verdict.txt"), "FAIL\n");
  assert.match(read("report.md"), /Overall: FAIL\n$/);
});

test("a failing audit cannot leave PASS", () => {
  const { run, read } = world("audit-fails", { audit: `echo '{"status":"fail"}'; exit 1` });
  assert.notEqual(run.status, 0);
  assert.equal(read("verdict.txt"), "FAIL\n");
});

for (const dirty of ["modified", "untracked"])
  test(`${dirty} files are refused before any step`, () => {
    const { run, folders, ran } = world(`dirty-${dirty}`, { dirty });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /Uncommitted changes/);
    assert.deepEqual(folders, []);
    for (const label of EXPECTED_STEPS) assert.ok(!ran(label), `${label} ran on a dirty checkout`);
  });

test("the real step table runs exactly the steps the audit expects", () => {
  const labels = execFileSync("bash", ["-c", `source ${quote(join(lab, "steps.sh"))}; for entry in "\${lab_steps[@]}"; do echo "\${entry%% *}"; done`], {
    encoding: "utf8",
  });
  assert.deepEqual(labels.trim().split("\n"), EXPECTED_STEPS);
});

test("verify.sh runs the committed step table on its own checkout and reads no override from the environment", () => {
  const source = readFileSync(verify, "utf8");
  assert.doesNotMatch(source, /\$\{?LAB_/);
  assert.match(source, /^exec bash "\$here\/runner\.sh" "\$root" "\$here\/steps\.sh" "\$root\/evidence"$/m);
});

test("the runner refuses to start without a checkout, a step table and an evidence root", () => {
  const run = spawnSync("bash", [runner], { encoding: "utf8" });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /Usage/);
});
