import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, openSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { labEnv } from "../lib/lab.mjs";
import { capture, listening, processGroup } from "../lib/ownership.mjs";
import { device } from "./ui.mjs";

const BOOT_TIMEOUT_MS = 5 * 60 * 1000;
const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);

export function androidSdk(source = process.env) {
  const sdk = source.ANDROID_HOME || join(homedir(), "Android/Sdk");
  if (!existsSync(join(sdk, "emulator/emulator")))
    throw Error(`No Android emulator in ${sdk}. Install the Android SDK with its emulator and set ANDROID_HOME.`);
  return sdk;
}

export function androidEnv(lab, source = process.env) {
  return { ...labEnv(lab, source), ANDROID_HOME: androidSdk(source) };
}

export function recordedEmulator(lab) {
  const { pidFile, avd, consolePort } = lab.android;
  if (!existsSync(pidFile)) return null;
  const pid = Number(readFileSync(pidFile, "utf8").trim());
  if (!Number.isInteger(pid) || pid < 2) return null;
  try {
    const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
    const owned =
      processGroup(pid) === pid &&
      readlinkSync(`/proc/${pid}/cwd`) === lab.root &&
      readlinkSync(`/proc/${pid}/exe`).startsWith(`${realpathSync(join(androidSdk(), "emulator"))}/`) &&
      args[args.indexOf("-avd") + 1] === avd &&
      args[args.indexOf("-port") + 1] === String(consolePort);
    return owned ? pid : null;
  } catch {
    return null;
  }
}

function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
}

function booted(lab) {
  try {
    return capture("adb", ["-s", lab.android.serial, "shell", "getprop", "sys.boot_completed"]) === "1";
  } catch {
    return false;
  }
}

export function assertOwnEmulator(lab) {
  const pid = recordedEmulator(lab);
  if (!pid || !booted(lab)) throw Error(`${lab.android.serial} is not this lab's booted emulator. Run node lab/android/cli.mjs up.`);
  return `${lab.android.serial} is ${lab.android.avd}, process group ${pid}`;
}

export function apkIdentity(lab) {
  if (!existsSync(lab.android.apk)) throw Error(`${lab.android.apk} is missing. Run node lab/android/build.mjs.`);
  const data = readFileSync(lab.android.apk);
  return { sha256: createHash("sha256").update(data).digest("hex"), bytes: data.length };
}

export function installedApk(lab) {
  const { serial, appId } = lab.android;
  const target = device(serial);
  const paths = target.shell("pm", "path", appId).split("\n").filter(Boolean);
  if (paths.length !== 1 || !/^package:\/data\/app\/[A-Za-z0-9_.~=\/-]+\/base\.apk$/.test(paths[0]))
    throw Error(`${appId} is not installed on ${serial} as one APK: ${paths.join(", ") || "no package"}`);
  const path = paths[0].slice("package:".length);
  const sha256 = target.shell("sha256sum", path).split(/\s+/)[0];
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw Error(`${serial} could not hash ${path}`);
  return { sha256, path };
}

export function assertBuiltApkInstalled(lab) {
  const built = apkIdentity(lab);
  const installed = installedApk(lab);
  if (installed.sha256 !== built.sha256)
    throw Error(`${lab.android.serial} has APK ${installed.sha256.slice(0, 12)} installed, this checkout built ${built.sha256.slice(0, 12)}. Run node lab/android/cli.mjs up.`);
  return { apk: built, installed };
}

export async function emulatorUp(lab) {
  const { avd, consolePort, serial, pidFile, log, appId } = lab.android;
  const sdk = androidSdk();
  if (!capture(join(sdk, "emulator/emulator"), ["-list-avds"]).split("\n").includes(avd))
    throw Error(`This machine has no Android virtual device named ${avd}. Create it with avdmanager (x86_64, API 36).`);
  let pid = recordedEmulator(lab);
  if (pid) say(`Emulator already running as process group ${pid}`);
  else {
    for (const port of [consolePort, consolePort + 1])
      if (await listening(port)) throw Error(`Port ${port} is held by something that is not this lab's emulator.`);
    const out = openSync(log, "w");
    const child = spawn(
      join(sdk, "emulator/emulator"),
      ["-avd", avd, "-port", String(consolePort), "-read-only", "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot"],
      { cwd: lab.root, env: androidEnv(lab), detached: true, stdio: ["ignore", out, out] },
    );
    child.unref();
    pid = child.pid;
    writeFileSync(pidFile, `${pid}\n`);
    say(`Started ${avd} read-only as process group ${pid}, log in ${log}`);
  }
  const deadline = Date.now() + BOOT_TIMEOUT_MS;
  while (!booted(lab)) {
    if (!groupAlive(pid)) throw Error(`Emulator process group ${pid} exited before it booted. See ${log}.`);
    if (Date.now() > deadline) throw Error(`${serial} did not boot within ${BOOT_TIMEOUT_MS / 1000}s. See ${log}.`);
    await sleep(2000);
  }
  if (recordedEmulator(lab) !== pid) throw Error(`${serial} booted but process group ${pid} is not the recorded emulator`);
  const target = device(serial);
  target.shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "0");
  for (const port of [lab.ports.api, lab.ports.web]) target.adb(["reverse", `tcp:${port}`, `tcp:${port}`]);
  const apk = apkIdentity(lab);
  target.adb(["install", "-r", lab.android.apk], { timeout: 5 * 60 * 1000 });
  const { installed } = assertBuiltApkInstalled(lab);
  say(`${serial} booted, ${appId} installed from APK ${apk.sha256.slice(0, 12)} (${apk.bytes} bytes), ports ${lab.ports.api} and ${lab.ports.web} reversed`);
  return {
    serial,
    avd,
    emulatorGroup: pid,
    release: target.shell("getprop", "ro.build.version.release"),
    sdk: Number(target.shell("getprop", "ro.build.version.sdk")),
    abi: target.shell("getprop", "ro.product.cpu.abi"),
    appId,
    apk,
    installed,
    reversedPorts: [lab.ports.api, lab.ports.web],
  };
}

export async function emulatorDown(lab) {
  const pid = recordedEmulator(lab);
  if (!pid) {
    if (existsSync(lab.android.pidFile)) say("Recorded emulator is gone or is not this lab's; nothing to stop");
    rmSync(lab.android.pidFile, { force: true });
    return;
  }
  say(`Stopping emulator process group ${pid}`);
  process.kill(-pid, "SIGTERM");
  for (let waited = 0; groupAlive(pid) && waited < 30000; waited += 250) await sleep(250);
  if (groupAlive(pid)) {
    say(`Process group ${pid} ignored SIGTERM; sending SIGKILL`);
    process.kill(-pid, "SIGKILL");
    for (let waited = 0; groupAlive(pid) && waited < 5000; waited += 250) await sleep(250);
  }
  if (groupAlive(pid)) throw Error(`Emulator process group ${pid} is still alive`);
  rmSync(lab.android.pidFile, { force: true });
}
