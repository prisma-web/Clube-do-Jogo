import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const RETIRED = "infra/legacy-theme-assets";
const hash = (file) => createHash("sha256").update(readFileSync(`${ROOT}/${file}`)).digest("hex");

test("the app's icon file comes from its generator", () => {
  const { status, stderr } = spawnSync(process.execPath, ["apps/mobile/scripts/icons.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(status, 0, stderr);
});

test("art withdrawn for its rights does not come back to the site or the app", () => {
  const retired = readdirSync(`${ROOT}/${RETIRED}`).filter((file) => file.endsWith(".webp"));
  assert.ok(retired.length > 0);
  const hashes = new Set(retired.map((file) => hash(`${RETIRED}/${file}`)));
  const shipped = execFileSync("git", ["ls-files", "-z", "apps", "packages"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter((file) => file.endsWith(".webp"));
  assert.deepEqual(shipped.filter((file) => retired.includes(basename(file)) || hashes.has(hash(file))), []);
});
