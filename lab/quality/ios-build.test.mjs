import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { xcodeVersion } from "../ios/device.mjs";

const bin = mkdtempSync(join(tmpdir(), "lab-ios-build-test-"));
after(() => rmSync(bin, { recursive: true, force: true }));

test("ios build: the Xcode version is read even when xcodebuild writes its second line late", () => {
  writeFileSync(join(bin, "xcodebuild"), "#!/bin/bash\necho 'Xcode 27.1'\nsleep 0.3\necho 'Build version 27A9275'\n");
  chmodSync(join(bin, "xcodebuild"), 0o755);
  const read = (script) =>
    execFileSync("bash", ["-c", `set -euo pipefail\n${script}`], { env: { PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" }).trim();
  assert.equal(xcodeVersion({ read }), "Xcode 27.1");
});
