import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PASSWORD } from "../lib/accounts.mjs";
import { currentLab } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { assertBuiltAppInstalled, recordedSimulator } from "./device.mjs";
import { closeHop, maestroArguments } from "./driver.mjs";
import { quote, recordedTunnel, remote } from "./remote.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const mac = remote(lab);
const device = recordedSimulator(lab, mac);
if (!device || device.state !== "Booted" || !recordedTunnel(lab)) throw Error(`${lab.ios.simulator} is not booted on ${mac.host} with its tunnel. Run node lab/ios/cli.mjs up.`);
const flow = join(evidence, "flow");
const read = (name) => JSON.parse(readFileSync(join(flow, name), "utf8"));
const hop3 = read("hop3.json");
const build = JSON.parse(readFileSync(join(evidence, "ios/build.json"), "utf8"));
const installed = assertBuiltAppInstalled(lab, mac, device.udid, build);
const clubName = hop3.expectedClubName;
const out = `${mac.dir}/maestro-${runId}`;
const steps = readFileSync(join(lab.root, "lab/ios/hop4.yaml"), "utf8");
if (!steps.includes("${CLUB_NAME}") || /[\r\n"\\]/.test(clubName)) throw Error(`cannot put the club name ${JSON.stringify(clubName)} into lab/ios/hop4.yaml`);
const resolved = steps.replaceAll("${CLUB_NAME}", `"${clubName}"`);

function runMaestro() {
  const log = mac.read(
    `
rm -rf ${out} && mkdir -p ${out}
print -r -- ${quote(resolved)} > ${out}/hop4.yaml
export MAESTRO_CLI_NO_ANALYTICS=1
set +e
maestro ${maestroArguments(device.udid, out)} -e EMAIL=${quote(hop3.account.email)} -e PASSWORD=${quote(PASSWORD)} ${out}/hop4.yaml 2>&1
echo "maestro exit $?"
`,
    { timeout: 15 * 60 * 1000 },
  );
  const outcomes = log.split("\n").filter((line) => /\.\.\. ?(COMPLETED|FAILED)$|^maestro exit /.test(line.trim()) || / (COMPLETED|FAILED)$/.test(line));
  writeFileSync(join(flow, "hop4.log"), log.replaceAll(PASSWORD, "[lab password]") + "\n");
  console.log(outcomes.join("\n"));
  const exit = /^maestro exit (\d+)$/m.exec(log)?.[1];
  if (exit !== "0") throw Error(`Maestro exited ${exit ?? "without a status"}`);
  const shot = mac.read(`find ${out} -name hop4.png | head -1`);
  if (!shot) throw Error("Maestro passed without a hop4.png");
  mac.fetch(shot, join(flow, "hop4.png"));
}

let failure = null;
try {
  runMaestro();
} catch (error) {
  failure = error;
}
await closeHop(mac, device.udid, out, failure === null);
if (failure) throw failure;
writeFileSync(
  join(flow, "hop4.json"),
  JSON.stringify(
    {
      account: hop3.account,
      expectedClubName: clubName,
      surface: "ios",
      device: { host: mac.host, simulator: lab.ios.simulator, udid: device.udid, runtime: device.runtime, appId: lab.ios.appId },
      build: { binarySha256: build.binarySha256, bundleSha256: build.bundleSha256 },
      installed,
      log: "hop4.log",
      screenshot: "hop4.png",
    },
    null,
    2,
  ) + "\n",
);
console.log(`the iOS app listed "${clubName}" for ${hop3.account.email} on ${mac.host}`);
