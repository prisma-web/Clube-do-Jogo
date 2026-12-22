import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { COOLDOWN, measureBatches, measureCool, settled, throttleCounts, throttledBetween } from "../lib/thermal.mjs";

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
  assert.deepEqual(throttleCounts(root), { core: 7, package: 20, cpus: 2 });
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
  const result = await measureCool(async () => ({ run: ++runs, samples: [runs] }), 5, { read: counters(0, 1, 1, 1), settle: async () => 0, log: () => {} });
  assert.equal(result.run, 2);
  assert.deepEqual(result.discardedAttempts, [{ before: { core: 0, package: 0 }, after: { core: 0, package: 1 }, samples: [1] }]);
  assert.deepEqual(result.thermalThrottle, { before: { core: 0, package: 1 }, after: { core: 0, package: 1 } });
});

test("thermal: gives up after the last allowed attempt throttled", async () => {
  let runs = 0;
  const read = counters(...Array.from({ length: 10 }, (_, i) => i));
  await assert.rejects(measureCool(async () => ++runs, 3, { read, settle: async () => 0, log: () => {} }), /throttled during each of 3 attempts/);
  assert.equal(runs, 3);
});

test("thermal: a counter that is not a count fails instead of reading as a number", () => {
  const root = cpuTree("text", { cpu0: { core_throttle_count: "", package_throttle_count: 1 } });
  assert.throws(() => throttleCounts(root), /core_throttle_count reads "", not a count/);
});

test("thermal: a move of either counter is a throttle, and a cpu that went offline cannot be compared", () => {
  const still = { core: 1, package: 1, cpus: 2 };
  assert.equal(throttledBetween(still, { ...still }), false);
  assert.equal(throttledBetween(still, { ...still, core: 2 }), true);
  assert.equal(throttledBetween(still, { ...still, package: 2 }), true);
  assert.throws(() => throttledBetween(still, { ...still, cpus: 1 }), /2 cpus before and 1 after/);
});

test("thermal: options given in part keep the lab's quiet window", async () => {
  const fake = clock([{ core: 0, package: 0 }]);
  assert.equal(await settled({ read: fake.read, sleep: fake.sleep, now: fake.now }), COOLDOWN.quietMs);
});

test("batches: a throttled batch is measured again alone, and the kept ones are pooled in order", async () => {
  let runs = 0;
  const load = (run) => ({ before: [run, 0, 0], after: [run, 1, 1] });
  const attempt = async () => ({ samples: [++runs, runs + 0.5], warmupSamples: [runs * 10], loadAverage: load(runs) });
  const result = await measureBatches(attempt, { batches: 3, attempts: 2 }, { read: counters(0, 0, 0, 1, 1, 1, 1, 1), settle: async () => 0, log: () => {} });
  assert.deepEqual(result.samples, [1, 1.5, 3, 3.5, 4, 4.5]);
  assert.deepEqual(result.warmupSamples, [10, 30, 40]);
  assert.deepEqual([result.count, result.warmup, result.throttled], [6, 3, false]);
  assert.deepEqual(result.loadAverage, { before: [1, 0, 0], after: [4, 1, 1] });
  assert.deepEqual(result.batches.map((batch) => batch.discardedAttempts.length), [0, 1, 0]);
});
