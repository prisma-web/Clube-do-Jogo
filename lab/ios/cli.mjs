import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentLab } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { simulatorDown, simulatorUp } from "./device.mjs";

const lab = currentLab();
const commands = {
  async up() {
    console.log(assertOwnStack(lab));
    const record = await simulatorUp(lab);
    const { EVIDENCE: evidence } = process.env;
    if (!evidence) return;
    mkdirSync(join(evidence, "ios"), { recursive: true });
    writeFileSync(join(evidence, "ios/device.json"), JSON.stringify(record, null, 2) + "\n");
  },
  down: () => simulatorDown(lab),
};
const command = commands[process.argv[2]];
if (!command) {
  console.error(`Usage: node lab/ios/cli.mjs ${Object.keys(commands).join("|")}`);
  process.exit(2);
}
try {
  await command();
} catch (error) {
  console.error(`[lab] ios ${process.argv[2]} failed: ${error.message}`);
  process.exitCode = 1;
}
