import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { typecheckResponses } from "../contract/typecheck.mjs";
import { currentLab, dbContainer } from "../lib/lab.mjs";
import { CONTRACT_CASES, audit } from "./gates.mjs";
import { parseStepTable } from "./table.mjs";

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

function typecheckRecorded(files) {
  const dir = mkdtempSync(join(tmpdir(), "lab-audit-"));
  try {
    const recorded = (path) => {
      if (!files[path]) throw Error(`${path} is missing`);
      return JSON.parse(files[path].toString("utf8"));
    };
    const cases = CONTRACT_CASES.map(({ name, key, status }, index) => ({
      name,
      key,
      status,
      body: recorded(`contract/${String(index + 1).padStart(2, "0")}-${name}.json`).body,
    }));
    cases.push({ name: "hop2", key: "invitePreview", status: 200, body: recorded("flow/hop2.json").body });
    const { ok, failing, output } = typecheckResponses(dir, cases);
    return { ok, failing, output: ok ? undefined : output.trim().slice(0, 2000) };
  } catch (error) {
    return { error: error.message };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function checkoutContext(files, lab = currentLab(), { pending = false } = {}) {
  const git = (...args) => execFileSync("git", ["-C", lab.root, ...args], { encoding: "utf8" });
  return {
    head: git("rev-parse", "--verify", "HEAD").trim(),
    porcelain: git("status", "--porcelain", "--untracked-files=normal"),
    dbContainer: dbContainer(lab),
    catalogContainer: lab.catalog.container,
    floors: JSON.parse(readFileSync(new URL("./floors.json", import.meta.url), "utf8")),
    steps: parseStepTable(readFileSync(new URL("../steps.sh", import.meta.url), "utf8")),
    typecheck: typecheckRecorded(files),
    pending,
  };
}

const args = process.argv.slice(2);
const folder = args.find((arg) => !arg.startsWith("--"));
if (!folder) {
  console.error("Usage: npm run lab:audit -- [--pending] <evidence folder>");
  process.exit(2);
}
const files = readEvidence(resolve(folder));
const output = audit(files, checkoutContext(files, currentLab(), { pending: args.includes("--pending") }));
console.log(JSON.stringify(output, null, 2));
process.exit(output.status === "pass" ? 0 : 1);
