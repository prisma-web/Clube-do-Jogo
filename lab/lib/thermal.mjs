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
  const total = (file) => folders.reduce((sum, folder) => sum + Number(readFileSync(join(folder, file), "utf8")), 0);
  return { core: total(COUNTERS.core), package: total(COUNTERS.package) };
}

export const throttledBetween = (before, after) => after.core !== before.core || after.package !== before.package;

export const COOLDOWN = { quietMs: 10000, limitMs: 180000, intervalMs: 1000 };

export async function settled({ read = throttleCounts, sleep = delay, now = Date.now, quietMs, limitMs, intervalMs } = COOLDOWN) {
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
