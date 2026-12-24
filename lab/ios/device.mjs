import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { currentLab } from "../lib/lab.mjs";
import { stopDrivers } from "./driver.mjs";
import { knownHosts, recordedHost, remote, tunnelDown, tunnelUp } from "./remote.mjs";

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

export function builtApp(lab, mac) {
  const { signed, linked, ...app } = JSON.parse(
    mac.read(`
cd ${mac.dir}/build/Build/Products/Release-iphonesimulator
app=$(ls -d *.app | head -1)
binary=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Info.plist")
nested=$(find "$app" -mindepth 1 -type d \\( -name '*.appex' -o -name '*.app' \\))
if [[ -n $nested ]]; then echo "The lab reads the entitlements of one app only, and this one embeds $nested" >&2; exit 1; fi
plist=$(mktemp)
as_json() { if [[ -s $plist ]]; then plutil -convert json -o - $plist; else echo '{}'; fi; }
codesign -d --entitlements - --xml "$app" > $plist
signed=$(as_json)
: > $plist
sections=$(otool -l "$app/$binary")
if [[ $sections == *"sectname __entitlements"* ]]; then segedit "$app/$binary" -extract __TEXT __entitlements $plist; fi
linked=$(as_json)
rm -f $plist
printf '{"app":"%s","bundleId":"%s","binarySha256":"%s","bundleSha256":"%s","signed":%s,"linked":%s}' "$app" \\
  "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" \\
  "$(shasum -a 256 "$app/$binary" | cut -d' ' -f1)" "$(shasum -a 256 "$app/main.jsbundle" | cut -d' ' -f1)" "$signed" "$linked"
`),
  );
  for (const name of Object.keys(signed))
    if (name in linked && JSON.stringify(signed[name]) !== JSON.stringify(linked[name])) throw Error(`${app.app} is signed with one ${name} and linked with another`);
  return { ...app, entitlements: { ...signed, ...linked } };
}

export const xcodeVersion = (mac) => mac.read("xcodebuild -version").split("\n")[0];

export function installedApp(lab, mac, udid) {
  return JSON.parse(
    mac.read(`
app=$(xcrun simctl get_app_container ${udid} ${lab.ios.appId} app)
binary=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Info.plist")
printf '{"binarySha256":"%s","bundleSha256":"%s"}' "$(shasum -a 256 "$app/$binary" | cut -d' ' -f1)" "$(shasum -a 256 "$app/main.jsbundle" | cut -d' ' -f1)"
`),
  );
}

export function assertBuiltAppInstalled(lab, mac, udid, built = builtApp(lab, mac)) {
  const installed = installedApp(lab, mac, udid);
  if (installed.binarySha256 !== built.binarySha256 || installed.bundleSha256 !== built.bundleSha256)
    throw Error(`${lab.ios.simulator} has another app installed than the one built on ${mac.host}. Run node lab/ios/cli.mjs up.`);
  return installed;
}

export async function simulatorUp(lab = currentLab()) {
  const mac = remote(lab);
  const { simulator, deviceType, appId } = lab.ios;
  const earlier = recordedHost(lab);
  if (earlier && earlier !== mac.host)
    throw Error(`This lab prepared a simulator on ${earlier}. Run npm run lab:down with that Mac reachable before using ${mac.host}.`);
  writeFileSync(lab.ios.hostFile, `${mac.host}\n`);
  let device = recordedSimulator(lab, mac);
  if (!device) {
    const udid = mac.read(`xcrun simctl create ${simulator} '${deviceType}' 2>/dev/null`).split("\n").pop();
    if (!UDID.test(udid)) throw Error(`${mac.host} could not create a "${deviceType}" simulator: ${udid}`);
    say(`Created simulator ${simulator} (${udid}) on ${mac.host}`);
    device = recordedSimulator(lab, mac);
  }
  writeFileSync(lab.ios.udidFile, `${driverUdids(lab, [device]).join("\n")}\n`);
  mac.run(
    `
if [[ ${device.state} != Booted ]]; then xcrun simctl boot ${device.udid}; fi
xcrun simctl bootstatus ${device.udid} -b | tail -1
xcrun simctl install ${device.udid} ${mac.dir}/build/Build/Products/Release-iphonesimulator/*.app
xcrun simctl get_app_container ${device.udid} ${appId} >/dev/null
`,
    { timeout: 15 * 60 * 1000 },
  );
  const installed = assertBuiltAppInstalled(lab, mac, device.udid);
  const tunnel = await tunnelUp(lab, mac.host);
  const health = mac.read(`curl -s -m 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:${lab.ports.web}/api/health || true`);
  if (health !== "200") throw Error(`${mac.host} does not reach this lab's web through the tunnel (HTTP ${health || "none"})`);
  say(`${simulator} booted on ${mac.host} with ${appId} installed; the stack answers there through the tunnel`);
  return { host: mac.host, simulator, udid: device.udid, runtime: device.runtime, deviceType, appId, installed, tunnelProcess: tunnel, forwardedPorts: [lab.ports.api, lab.ports.web] };
}

export function driverUdids(lab, devices) {
  const recorded = existsSync(lab.ios.udidFile) ? readFileSync(lab.ios.udidFile, "utf8").split("\n") : [];
  return [...new Set([...devices.map((device) => device.udid), ...recorded])].filter((udid) => UDID.test(udid));
}

async function deleteOn(lab, mac, options) {
  const failures = [];
  const devices = simulators(mac, lab.ios.simulator);
  for (const udid of driverUdids(lab, devices)) await stopDrivers(mac, udid, options).catch((error) => failures.push(error.message));
  try {
    for (const device of devices) {
      say(`Deleting simulator ${lab.ios.simulator} (${device.udid}) on ${mac.host}`);
      mac.run(`xcrun simctl shutdown ${device.udid} 2>/dev/null || true\nxcrun simctl delete ${device.udid}`);
    }
    if (simulators(mac, lab.ios.simulator).length) throw Error(`${lab.ios.simulator} is still on ${mac.host}`);
  } catch (error) {
    failures.push(error.message);
  }
  if (failures.length) throw Error(failures.join("; "));
}

export async function simulatorDelete(lab = currentLab(), connect = remote, options) {
  for (const host of knownHosts(lab)) await deleteOn(lab, connect(lab, host), options);
  rmSync(lab.ios.hostFile, { force: true });
  rmSync(lab.ios.udidFile, { force: true });
}

export async function simulatorDown(lab = currentLab()) {
  await tunnelDown(lab);
  await simulatorDelete(lab);
}
