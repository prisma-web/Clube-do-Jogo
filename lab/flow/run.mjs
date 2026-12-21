import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { typecheckResponses } from "../contract/typecheck.mjs";
import { currentLab, labEnv } from "../lib/lab.mjs";
import { androidEnv } from "../android/device.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
mkdirSync(join(evidence, "flow"), { recursive: true });
const run = spawnSync(join(lab.root, "node_modules/.bin/playwright"), ["test", "-c", "lab/playwright.config.mjs"], {
  cwd: lab.root,
  stdio: "inherit",
  env: { ...labEnv(lab), CLUBE_E2E_RUN_ID: runId },
});
if (run.status !== 0) process.exit(run.status ?? 1);
const hop3 = spawnSync(process.execPath, ["lab/android/hop3.mjs"], { cwd: lab.root, stdio: "inherit", env: androidEnv(lab) });
if (hop3.status !== 0) process.exit(hop3.status ?? 1);
const hop4 = spawnSync(process.execPath, ["lab/ios/hop4.mjs"], { cwd: lab.root, stdio: "inherit", env: labEnv(lab) });
if (hop4.status !== 0) process.exit(hop4.status ?? 1);
const hop2 = JSON.parse(readFileSync(join(evidence, "flow/hop2.json"), "utf8"));
const typed = typecheckResponses(join(evidence, "flow/typecheck"), [{ name: "hop2", key: "invitePreview", status: hop2.status, body: hop2.body }]);
console.log(typed.ok ? "hop 2 response matches invitePreview in packages/data/src/api-contracts.ts" : typed.output);
process.exit(typed.ok ? 0 : 1);
