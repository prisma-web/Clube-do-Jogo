import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const COUNTERS = { core: "core_throttle_count", package: "package_throttle_count" };

export function throttleCounts(root = "/sys/devices/system/cpu") {
  const folders = readdirSync(root)
    .filter((name) => /^cpu\d+$/.test(name))
    .map((name) => join(root, name, "thermal_throttle"))
    .filter((folder) => Object.values(COUNTERS).every((file) => existsSync(join(folder, file))));
  if (!folders.length)
    throw Error(`${root}/cpu*/thermal_throttle has no throttle counters, so this machine cannot say whether it was throttled`);
  const count = (folder, file) => {
    const text = readFileSync(join(folder, file), "utf8").trim();
    if (!/^\d+$/.test(text)) throw Error(`${join(folder, file)} reads ${JSON.stringify(text)}, not a count`);
    return Number(text);
  };
  const total = (file) => folders.reduce((sum, folder) => sum + count(folder, file), 0);
  return { core: total(COUNTERS.core), package: total(COUNTERS.package), cpus: folders.length };
}

export function throttledBetween(before, after) {
  if (before.cpus !== undefined && after.cpus !== before.cpus)
    throw Error(`the throttle counters came from ${before.cpus} cpus before and ${after.cpus} after; a cpu went offline or online, so they cannot be compared`);
  return after.core !== before.core || after.package !== before.package;
}

export const COOLDOWN = { quietMs: 10000, limitMs: 180000, intervalMs: 1000 };

export async function settled(options = {}) {
  const { read = throttleCounts, sleep = delay, now = Date.now, quietMs, limitMs, intervalMs } = { ...COOLDOWN, ...options };
  const started = now();
  const first = read();
  let last = first;
  let stillSince = started;
  while (now() - stillSince < quietMs) {
    if (now() - started >= limitMs)
      throw Error(
        `The machine is still throttling after ${limitMs / 1000} s: core ${first.core}→${last.core}, package ${first.package}→${last.package}. Measure when it is cooler.`,
      );
    await sleep(intervalMs);
    const next = read();
    if (throttledBetween(last, next)) stillSince = now();
    last = next;
  }
  return now() - started;
}

export async function measureCool(measure, attempts, { read = throttleCounts, settle = settled, log = console.log } = {}) {
  const discardedAttempts = [];
  for (;;) {
    const cooldown = { ...COOLDOWN, waitedMs: await settle() };
    const thermalThrottle = { before: read() };
    const measured = await measure();
    thermalThrottle.after = read();
    if (!throttledBetween(thermalThrottle.before, thermalThrottle.after)) return { ...measured, cooldown, thermalThrottle, discardedAttempts };
    const discarded = { ...thermalThrottle, samples: measured.samples };
    discardedAttempts.push(discarded);
    log(`Attempt ${discardedAttempts.length} was throttled: ${JSON.stringify(discarded)}`);
    if (discardedAttempts.length === attempts) throw Error(`The machine throttled during each of ${attempts} attempts. Measure when it is cooler.`);
  }
}

export async function measureBatches(measure, { batches: count, attempts }, options) {
  const batches = [];
  for (let i = 0; i < count; i++) batches.push(await measureCool(measure, attempts, options));
  const samples = batches.flatMap((batch) => batch.samples);
  const warmupSamples = batches.flatMap((batch) => batch.warmupSamples);
  return {
    count: samples.length,
    warmup: warmupSamples.length,
    warmupSamples,
    samples,
    loadAverage: { before: batches[0].loadAverage.before, after: batches.at(-1).loadAverage.after },
    batches,
    throttled: batches.some(({ thermalThrottle: { before, after } }) => throttledBetween(before, after)),
  };
}
