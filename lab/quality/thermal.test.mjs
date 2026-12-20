import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { throttleCounts } from "../lib/thermal.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-thermal-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

function cpuTree(name, cpus) {
  const root = join(scratch, name);
  mkdirSync(root, { recursive: true });
  for (const [cpu, counts] of Object.entries(cpus)) {
    mkdirSync(join(root, cpu, "thermal_throttle"), { recursive: true });
    for (const [file, value] of Object.entries(counts)) writeFileSync(join(root, cpu, "thermal_throttle", file), `${value}\n`);
  }
  return root;
}

test("thermal: adds each counter across every cpu and skips folders that are not cpus", () => {
  const root = cpuTree("two", {
    cpu0: { core_throttle_count: 3, package_throttle_count: 10 },
    cpu1: { core_throttle_count: 4, package_throttle_count: 10 },
    cpufreq: {},
  });
  assert.deepEqual(throttleCounts(root), { core: 7, package: 20 });
});

test("thermal: a machine without throttle counters fails and says what is missing", () => {
  const root = cpuTree("none", { cpu0: {} });
  assert.throws(() => throttleCounts(root), /thermal_throttle.*cannot say whether it was throttled/s);
});
