import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

function configurationCheck(workflow) {
  const text = readFileSync(join(ROOT, ".github/workflows", workflow), "utf8");
  assert.match(text, /^ {6}EXPO_PUBLIC_MEDIA_UPLOADS: \$\{\{ vars\.EXPO_PUBLIC_MEDIA_UPLOADS \}\}$/m, "the job must hand the variable to the build");
  const [, step] = text.split("- name: Check tag and release configuration\n");
  const [, script] = /^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(step);
  const names = [...text.matchAll(/^ {6,10}([A-Z][A-Z0-9_]+): \$\{\{/gm)].map(([, name]) => name);
  return (values) =>
    spawnSync("bash", ["-eo", "pipefail", "-c", script], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        ...Object.fromEntries(names.map((name) => [name, "x"])),
        TAG: "v1.2.3",
        REF_TYPE: "tag",
        EXPO_PUBLIC_CF_API_URL: "",
        EXPO_PUBLIC_NEON_DATA_API_URL: "",
        GITHUB_ENV: "/dev/null",
        ...values,
      },
    });
}

for (const workflow of ["android-release.yml", "ios-release.yml"])
  test(`${workflow} warns, without failing, when the app would ship with uploads off`, () => {
    const check = configurationCheck(workflow);
    for (const [value, warned] of [["1", false], ["", true], ["true", true]]) {
      const { status, stdout, stderr } = check({ EXPO_PUBLIC_MEDIA_UPLOADS: value });
      assert.equal(status, 0, stdout + stderr);
      assert.equal(/^::warning::.*EXPO_PUBLIC_MEDIA_UPLOADS/m.test(stdout), warned, `value "${value}": ${stdout}`);
    }
  });
