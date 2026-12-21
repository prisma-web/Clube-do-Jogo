import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { measureCool, settled, throttleCounts } from "../lib/thermal.mjs";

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

function clock(readings) {
  let now = 0;
  let index = 0;
  return {
    read: () => readings[Math.min(index++, readings.length - 1)],
    sleep: async (ms) => void (now += ms),
    now: () => now,
  };
}

test("thermal: waits until the counters stay still for the quiet window and says how long it took", async () => {
  const moving = [1, 2, 3, 4].map((count) => ({ core: count, package: count }));
  const fake = clock([...moving, { core: 4, package: 4 }]);
  const waited = await settled({ ...fake, quietMs: 3000, limitMs: 60000, intervalMs: 1000 });
  assert.equal(waited, 6000);
});

test("thermal: a machine that never stops throttling fails with the counters it saw", async () => {
  let count = 0;
  const fake = clock([]);
  fake.read = () => ({ core: 0, package: count++ });
  await assert.rejects(settled({ ...fake, quietMs: 3000, limitMs: 10000, intervalMs: 1000 }), /still throttling after 10 s.*package 0→10/s);
});

function counters(...packages) {
  let index = 0;
  return () => ({ core: 0, package: packages[Math.min(index++, packages.length - 1)] });
}

test("thermal: measures again when the counters moved and keeps the first still attempt with the ones it discarded", async () => {
  let runs = 0;
  const result = await measureCool(async () => ({ run: ++runs }), 5, { read: counters(0, 1, 1, 1), settle: async () => 0, log: () => {} });
  assert.equal(result.run, 2);
  assert.deepEqual(result.discardedAttempts, [{ before: { core: 0, package: 0 }, after: { core: 0, package: 1 } }]);
  assert.deepEqual(result.thermalThrottle, { before: { core: 0, package: 1 }, after: { core: 0, package: 1 } });
});

test("thermal: gives up after the last allowed attempt throttled", async () => {
  let runs = 0;
  const read = counters(...Array.from({ length: 10 }, (_, i) => i));
  await assert.rejects(measureCool(async () => ++runs, 3, { read, settle: async () => 0, log: () => {} }), /throttled during each of 3 attempts/);
  assert.equal(runs, 3);
});
