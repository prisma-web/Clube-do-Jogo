import { currentLab } from "../lib/lab.mjs";
import { iosHost, remote, tunnelDown, tunnelUp } from "./remote.mjs";

const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);
const UDID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;

function simulators(mac, name) {
  const listed = JSON.parse(mac.read("xcrun simctl list devices -j"));
  return Object.entries(listed.devices).flatMap(([runtime, devices]) =>
    devices.filter((device) => device.name === name).map((device) => ({ udid: device.udid, state: device.state, runtime: runtime.split(".").pop() })),
  );
}

export function recordedSimulator(lab, mac = remote(lab)) {
  const found = simulators(mac, lab.ios.simulator);
  if (found.length > 1) throw Error(`${mac.host} has ${found.length} simulators named ${lab.ios.simulator}. Run npm run lab:down.`);
  return found[0] ?? null;
}

export async function simulatorUp(lab = currentLab()) {
  const mac = remote(lab);
  const { simulator, deviceType, appId } = lab.ios;
  let device = recordedSimulator(lab, mac);
  if (!device) {
    const udid = mac.read(`xcrun simctl create ${simulator} '${deviceType}' 2>/dev/null`).split("\n").pop();
    if (!UDID.test(udid)) throw Error(`${mac.host} could not create a "${deviceType}" simulator: ${udid}`);
    say(`Created simulator ${simulator} (${udid}) on ${mac.host}`);
    device = recordedSimulator(lab, mac);
  }
  mac.run(
    `
if [[ ${device.state} != Booted ]]; then xcrun simctl boot ${device.udid}; fi
xcrun simctl bootstatus ${device.udid} -b | tail -1
xcrun simctl install ${device.udid} ${mac.dir}/build/Build/Products/Release-iphonesimulator/*.app
xcrun simctl get_app_container ${device.udid} ${appId} >/dev/null
`,
    { timeout: 15 * 60 * 1000 },
  );
  const tunnel = await tunnelUp(lab, mac.host);
  const health = mac.read(`curl -s -m 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:${lab.ports.web}/api/health || true`);
  if (health !== "200") throw Error(`${mac.host} does not reach this lab's web through the tunnel (HTTP ${health || "none"})`);
  say(`${simulator} booted on ${mac.host} with ${appId} installed; the stack answers there through the tunnel`);
  return { host: mac.host, simulator, udid: device.udid, runtime: device.runtime, deviceType, appId, tunnelProcess: tunnel, forwardedPorts: [lab.ports.api, lab.ports.web] };
}

export async function simulatorDown(lab = currentLab()) {
  await tunnelDown(lab);
  if (!process.env.LAB_IOS_HOST) return;
  const mac = remote(lab, iosHost());
  const device = recordedSimulator(lab, mac);
  if (!device) return;
  say(`Deleting simulator ${lab.ios.simulator} (${device.udid}) on ${mac.host}`);
  mac.run(`xcrun simctl shutdown ${device.udid} 2>/dev/null || true\nxcrun simctl delete ${device.udid}`);
  if (recordedSimulator(lab, mac)) throw Error(`${lab.ios.simulator} is still on ${mac.host}`);
}
