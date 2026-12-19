import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { currentLab } from "./lib/lab.mjs";

const { root } = currentLab();
const FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const sorted = (value = {}) => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));

function mismatches() {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const problems = [];
  let checked = 0;
  let absentOptional = 0;
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path.includes("node_modules/")) {
      const manifestPath = join(root, path, "package.json");
      if (!existsSync(manifestPath)) {
        problems.push(`${path || "."}: package.json is missing`);
        continue;
      }
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      for (const field of FIELDS)
        if (sorted(manifest[field]) !== sorted(entry[field])) problems.push(`${path || "."}: ${field} differs from package-lock.json`);
      continue;
    }
    checked++;
    const installed = join(root, path);
    if (entry.link) {
      if (!existsSync(installed) || realpathSync(installed) !== realpathSync(join(root, entry.resolved)))
        problems.push(`${path}: link does not point at ${entry.resolved}`);
      continue;
    }
    const manifestPath = join(installed, "package.json");
    if (!existsSync(manifestPath)) {
      if (entry.optional) absentOptional++;
      else problems.push(`${path}: not installed`);
      continue;
    }
    const { version } = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (version !== entry.version) problems.push(`${path}: installed ${version}, lock has ${entry.version}`);
  }
  return { problems, checked, absentOptional };
}

let result = mismatches();
if (result.problems.length) {
  console.log(`node_modules does not match package-lock.json (${result.problems.length} differences):`);
  for (const problem of result.problems.slice(0, 20)) console.log(`  ${problem}`);
  console.log("Running npm ci");
  const install = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: root, stdio: "inherit" });
  if (install.status !== 0) process.exit(install.status ?? 1);
  result = mismatches();
  if (result.problems.length) {
    console.log(`Still ${result.problems.length} differences after npm ci:`);
    for (const problem of result.problems.slice(0, 20)) console.log(`  ${problem}`);
    process.exit(1);
  }
} else console.log("npm ci skipped: node_modules already matches package-lock.json.");
console.log(
  `Checked ${result.checked} lock entries against node_modules: every installed version matches, ${result.absentOptional} optional packages for other platforms absent, every workspace manifest equals its lock entry.`,
);
