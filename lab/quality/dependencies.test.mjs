import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { forThisHost, mismatches } from "../dependencies.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-dependencies-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
const HOST = { os: "linux", cpu: "x64", libc: "glibc" };
let count = 0;

function checkout({ lock = {}, installed = {}, hidden, overrides, extra = [] } = {}) {
  const root = join(scratch, String(count++));
  const write = (path, value) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(value));
  };
  const packages = {
    "": { name: "root", workspaces: ["apps/*"], devDependencies: { left: "1.0.0" } },
    "apps/web": { name: "web", dependencies: { right: "2.0.0" } },
    "node_modules/web": { resolved: "apps/web", link: true },
    "node_modules/left": { version: "1.0.0", integrity: "sha512-left" },
    "node_modules/right": { version: "2.0.0", integrity: "sha512-right" },
    "node_modules/@scope/native-linux-x64": { version: "3.0.0", integrity: "sha512-x64", optional: true, os: ["linux"], cpu: ["x64"], libc: ["glibc"] },
    "node_modules/@scope/native-darwin-arm64": { version: "3.0.0", integrity: "sha512-arm", optional: true, os: ["darwin"], cpu: ["arm64"] },
    ...lock,
  };
  write("package.json", { name: "root", workspaces: ["apps/*"], devDependencies: { left: "1.0.0" }, overrides });
  write("apps/web/package.json", { name: "web", dependencies: { right: "2.0.0" } });
  write("package-lock.json", { lockfileVersion: 3, packages });
  const present = { left: "1.0.0", right: "2.0.0", "@scope/native-linux-x64": "3.0.0", ...installed };
  for (const [name, version] of Object.entries(present)) if (version) write(`node_modules/${name}/package.json`, { name, version });
  for (const path of extra) write(`${path}/package.json`, { name: "extra", version: "9.9.9" });
  symlinkSync(join(root, "apps/web"), join(root, "node_modules/web"));
  write(
    "node_modules/.package-lock.json",
    hidden ?? {
      packages: Object.fromEntries(
        Object.entries(packages).filter(([path, entry]) => path.includes("node_modules/") && !entry.link && present[path.replace("node_modules/", "")]),
      ),
    },
  );
  return root;
}

const problems = (options) => mismatches(checkout(options), HOST).problems;

test("a tree that matches its lock has no differences and counts the other platform's package as absent", () => {
  const result = mismatches(checkout(), HOST);
  assert.deepEqual(result.problems, []);
  assert.equal(result.absentOptional, 1);
});

test("a package the lock does not name is a difference, at the root, nested or in a workspace", () => {
  for (const extra of ["node_modules/stale", "node_modules/left/node_modules/stale", "node_modules/@scope/stale", "apps/web/node_modules/right"])
    assert.match(problems({ extra: [extra] }).join(), new RegExp(`${extra}: in node_modules, absent from package-lock.json`));
});

test("the optional package of this platform must be installed, the others may be absent", () => {
  assert.match(problems({ installed: { "@scope/native-linux-x64": null } }).join(), /native-linux-x64: not installed, and it is the optional package for this platform/);
  assert.equal(forThisHost({ os: ["linux"], cpu: ["x64"], libc: ["musl"] }, HOST), false);
  assert.equal(forThisHost({ os: ["!win32"] }, HOST), true);
  assert.equal(forThisHost({ os: ["darwin"] }, HOST), false);
});

test("another installed version, or what npm recorded with another integrity, is a difference", () => {
  assert.match(problems({ installed: { left: "1.0.1" } }).join(), /left: installed 1.0.1, lock has 1.0.0/);
  const hidden = { packages: { "node_modules/left": { version: "1.0.0", integrity: "sha512-other" } } };
  assert.match(problems({ hidden }).join(), /left: npm installed 1.0.0, lock has 1.0.0 with another integrity/);
});

test("a root override that the lock does not hold is a difference", () => {
  assert.deepEqual(problems({ overrides: { left: "1.0.0", right: "^2.0.0" } }), []);
  assert.match(problems({ overrides: { left: "1.0.1" } }).join(), /lock has 1.0.0, package.json overrides left to 1.0.1/);
  assert.match(problems({ overrides: { right: "^2.1.0" } }).join(), /overrides right to \^2.1.0/);
  assert.match(problems({ overrides: { right: ">=2" } }).join(), /cannot read it/);
});
