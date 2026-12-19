import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MOBILE = "apps/mobile/";
const CONFIG_IMPORTS = ["apps/mobile/src/theme/theme-fonts.generated.json"];
const BUILD_OUTPUT = new Set(["build", ".gradle", ".cxx", ".kotlin", "Pods", "local.properties", ".xcode.env.local"]);

export function isPrebuildInput(path) {
  if (path === "package-lock.json" || CONFIG_IMPORTS.includes(path)) return true;
  return path.startsWith(MOBILE) && !path.startsWith(`${MOBILE}src/`);
}

export function prebuildInputs(root, settings) {
  const tracked = execFileSync("git", ["-C", root, "ls-files", "-z", "--", "apps/mobile", "package-lock.json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter((path) => path && isPrebuildInput(path))
    .sort();
  const hash = createHash("sha256");
  for (const path of tracked) hash.update(`${path}\0`).update(readFileSync(join(root, path))).update("\0");
  hash.update(JSON.stringify(settings));
  return hash.digest("hex");
}

export function nativeTree(dir) {
  const hash = createHash("sha256");
  const walk = (current, prefix) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (BUILD_OUTPUT.has(entry.name)) continue;
      const path = `${prefix}${entry.name}`;
      if (entry.isDirectory()) walk(join(current, entry.name), `${path}/`);
      else if (entry.isFile()) hash.update(`${path}\0`).update(readFileSync(join(current, entry.name))).update("\0");
      else hash.update(`${path}\0link\0`);
    }
  };
  walk(dir, "");
  return hash.digest("hex");
}
