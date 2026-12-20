import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
