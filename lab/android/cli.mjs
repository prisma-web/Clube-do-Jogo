import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentLab } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { emulatorDown, emulatorUp } from "./device.mjs";

const lab = currentLab();
const commands = {
  async up() {
    console.log(assertOwnStack(lab));
    const record = await emulatorUp(lab);
    const { EVIDENCE: evidence } = process.env;
    if (!evidence) return;
    mkdirSync(join(evidence, "android"), { recursive: true });
    writeFileSync(join(evidence, "android/device.json"), JSON.stringify(record, null, 2) + "\n");
  },
  down: () => emulatorDown(lab),
};
const command = commands[process.argv[2]];
if (!command) {
  console.error(`Usage: node lab/android/cli.mjs ${Object.keys(commands).join("|")}`);
  process.exit(2);
}
try {
  await command();
} catch (error) {
  console.error(`[lab] android ${process.argv[2]} failed: ${error.message}`);
  process.exitCode = 1;
}
