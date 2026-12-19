import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { currentLab, dbContainer } from "../lib/lab.mjs";
import { audit } from "./gates.mjs";

function readEvidence(folder) {
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else files[relative(folder, path)] = readFileSync(path);
    }
  };
  walk(folder);
  return files;
}

function checkoutContext(lab = currentLab(), { pending = false } = {}) {
  const git = (...args) => execFileSync("git", ["-C", lab.root, ...args], { encoding: "utf8" });
  return {
    head: git("rev-parse", "--verify", "HEAD").trim(),
    porcelain: git("status", "--porcelain", "--untracked-files=normal"),
    dbContainer: dbContainer(lab),
    catalogContainer: lab.catalog.container,
    floors: JSON.parse(readFileSync(new URL("./floors.json", import.meta.url), "utf8")),
    pending,
  };
}

const args = process.argv.slice(2);
const folder = args.find((arg) => !arg.startsWith("--"));
if (!folder) {
  console.error("Usage: npm run lab:audit -- [--pending] <evidence folder>");
  process.exit(2);
}
const output = audit(readEvidence(resolve(folder)), checkoutContext(currentLab(), { pending: args.includes("--pending") }));
console.log(JSON.stringify(output, null, 2));
process.exit(output.status === "pass" ? 0 : 1);
