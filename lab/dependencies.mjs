import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { currentLab } from "./lib/lab.mjs";

const FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const sorted = (value = {}) => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));

const HOST = { os: process.platform, cpu: process.arch, libc: process.report.getReport().header.glibcVersionRuntime ? "glibc" : "musl" };

export function forThisHost(entry, host = HOST) {
  const fits = (wanted, actual) => {
    if (!wanted?.length) return true;
    if (wanted.includes(`!${actual}`)) return false;
    return wanted.includes(actual) || wanted.every((value) => value.startsWith("!"));
  };
  return fits(entry.os, host.os) && fits(entry.cpu, host.cpu) && (host.os !== "linux" || fits(entry.libc, host.libc));
}

function installedPackages(root, lock) {
  const found = [];
  const walk = (modules, prefix) => {
    if (!existsSync(modules)) return;
    for (const name of readdirSync(modules)) {
      if (name.startsWith(".")) continue;
      const names = name.startsWith("@") ? readdirSync(join(modules, name)).map((child) => `${name}/${child}`) : [name];
      for (const child of names) {
        const path = `${prefix}node_modules/${child}`;
        found.push(path);
        if (!lstatSync(join(modules, child)).isSymbolicLink()) walk(join(modules, child, "node_modules"), `${path}/`);
      }
    }
  };
  walk(join(root, "node_modules"), "");
  for (const path of Object.keys(lock.packages))
    if (path && !path.includes("node_modules/")) walk(join(root, path, "node_modules"), `${path}/`);
  return found;
}

export function mismatches(root, host = HOST) {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const problems = [];
  let checked = 0;
  let absentOptional = 0;
  const rootManifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const hidden = join(root, "node_modules/.package-lock.json");
  if (!existsSync(hidden)) problems.push("node_modules/.package-lock.json is missing");
  else {
    const installed = JSON.parse(readFileSync(hidden, "utf8")).packages ?? {};
    for (const [path, entry] of Object.entries(installed)) {
      const locked = lock.packages[path];
      if (!locked) problems.push(`${path}: installed by npm, absent from package-lock.json`);
      else if (!entry.link && (entry.version !== locked.version || entry.integrity !== locked.integrity))
        problems.push(`${path}: npm installed ${entry.version}, lock has ${locked.version} with another integrity`);
    }
  }
  for (const [name, wanted] of Object.entries(rootManifest.overrides ?? {})) {
    if (typeof wanted !== "string") {
      problems.push(`override of ${name} is not a version, so this check cannot read it`);
      continue;
    }
    const range = /^(\^?)(\d+)\.(\d+)\.(\d+)$/.exec(wanted);
    if (!range) {
      problems.push(`override of ${name} to ${wanted} is not an exact or caret version, so this check cannot read it`);
      continue;
    }
    const base = range.slice(2).map(Number);
    const holds = (version) => {
      const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);
      if (!parts) return false;
      if (!range[1]) return parts.join(".") === base.join(".");
      return parts[0] === base[0] && (parts[1] > base[1] || (parts[1] === base[1] && parts[2] >= base[2]));
    };
    for (const [path, entry] of Object.entries(lock.packages)) {
      if (!path.endsWith(`node_modules/${name}`) || entry.link) continue;
      if (!holds(entry.version))
        problems.push(`${path}: lock has ${entry.version}, package.json overrides ${name} to ${wanted}`);
    }
  }
  for (const path of installedPackages(root, lock))
    if (!lock.packages[path]) problems.push(`${path}: in node_modules, absent from package-lock.json`);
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
      const platformBound = entry.os?.length || entry.cpu?.length || entry.libc?.length;
      if (entry.optional && !(platformBound && forThisHost(entry, host))) absentOptional++;
      else problems.push(`${path}: not installed${entry.optional ? ", and it is the optional package for this platform" : ""}`);
      continue;
    }
    const { version } = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (version !== entry.version) problems.push(`${path}: installed ${version}, lock has ${entry.version}`);
  }
  return { problems, checked, absentOptional };
}

function main() {
  const { root } = currentLab();
  let result = mismatches(root);
  if (result.problems.length) {
    console.log(`node_modules does not match package-lock.json (${result.problems.length} differences):`);
    for (const problem of result.problems.slice(0, 20)) console.log(`  ${problem}`);
    console.log("Running npm ci");
    const install = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: root, stdio: "inherit" });
    if (install.status !== 0) process.exit(install.status ?? 1);
    result = mismatches(root);
    if (result.problems.length) {
      console.log(`Still ${result.problems.length} differences after npm ci:`);
      for (const problem of result.problems.slice(0, 20)) console.log(`  ${problem}`);
      process.exit(1);
    }
  } else console.log("npm ci skipped: node_modules already matches package-lock.json.");
  console.log(
    `Checked ${result.checked} lock entries against node_modules: every installed version matches, nothing is installed that the lock does not name, ${result.absentOptional} optional packages for other platforms absent, every workspace manifest equals its lock entry and the root overrides hold.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
