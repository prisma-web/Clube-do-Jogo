import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, openSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { labEnv } from "../lib/lab.mjs";
import { processGroup } from "../lib/ownership.mjs";

const SSH_OPTIONS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=30"];
const PREAMBLE = 'set -euo pipefail\nexport PATH="/opt/homebrew/bin:$HOME/.maestro/bin:$PATH" LANG=en_US.UTF-8\n';
const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);

const HOST = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function recordedHost(lab) {
  if (!existsSync(lab.ios.hostFile)) return null;
  const host = readFileSync(lab.ios.hostFile, "utf8").trim();
  return HOST.test(host) ? host : null;
}

export function knownHosts(lab, source = process.env) {
  return [...new Set([recordedHost(lab), HOST.test(source.LAB_IOS_HOST ?? "") ? source.LAB_IOS_HOST : null].filter(Boolean))];
}

export function iosHost(source = process.env) {
  const host = source.LAB_IOS_HOST;
  if (!host || !HOST.test(host))
    throw Error("LAB_IOS_HOST is not set. The iOS steps need a Mac with Xcode, CocoaPods, Node and Maestro reachable as `ssh $LAB_IOS_HOST`.");
  return host;
}

export const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

export function remote(lab, host = iosHost()) {
  const env = labEnv(lab);
  function run(script, { capture = false, timeout = 10 * 60 * 1000 } = {}) {
    const result = spawnSync("ssh", [...SSH_OPTIONS, host, "/bin/zsh", "-s"], {
      input: PREAMBLE + script,
      env,
      encoding: "utf8",
      timeout,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["pipe", capture ? "pipe" : "inherit", "inherit"],
    });
    if (result.status !== 0) throw Error(`a command on ${host} exited ${result.status ?? result.signal}`);
    return capture ? result.stdout.trim() : "";
  }
  return {
    host,
    dir: `Library/Caches/clube-lab/${lab.projectId}`,
    run,
    read: (script, options) => run(script, { ...options, capture: true }),
    copyTo(local, remotePath, args = [], input) {
      execFileSync("rsync", ["-a", "-e", `ssh ${SSH_OPTIONS.join(" ")}`, ...args, local, `${host}:${remotePath}`], {
        env,
        input,
        stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
        timeout: 10 * 60 * 1000,
      });
    },
    fetch(remotePath, local) {
      execFileSync("rsync", ["-a", "-e", `ssh ${SSH_OPTIONS.join(" ")}`, `${host}:${remotePath}`, local], { env, stdio: "inherit", timeout: 5 * 60 * 1000 });
    },
  };
}

export function recordedTunnel(lab) {
  const { tunnelPid } = lab.ios;
  if (!existsSync(tunnelPid)) return null;
  const pid = Number(readFileSync(tunnelPid, "utf8").trim());
  if (!Number.isInteger(pid) || pid < 2) return null;
  try {
    const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
    const host = recordedHost(lab);
    const owned =
      processGroup(pid) === pid &&
      readlinkSync(`/proc/${pid}/cwd`) === lab.root &&
      args[0] === "ssh" &&
      [lab.ports.api, lab.ports.web].every((port) => args.includes(`${port}:127.0.0.1:${port}`)) &&
      host !== null &&
      args.at(-1) === host;
    return owned ? pid : null;
  } catch {
    return null;
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function tunnelUp(lab, host = iosHost()) {
  let pid = recordedTunnel(lab);
  if (pid) return pid;
  const forwards = [lab.ports.api, lab.ports.web].flatMap((port) => ["-R", `${port}:127.0.0.1:${port}`]);
  const log = openSync(lab.ios.tunnelLog, "w");
  const child = spawn("ssh", [...SSH_OPTIONS, "-o", "ExitOnForwardFailure=yes", "-N", ...forwards, host], {
    cwd: lab.root,
    env: labEnv(lab),
    detached: true,
    stdio: ["ignore", log, log],
  });
  child.unref();
  pid = child.pid;
  writeFileSync(lab.ios.tunnelPid, `${pid}\n`);
  await sleep(4000);
  if (!alive(pid)) throw Error(`The tunnel to ${host} closed at once: ${readFileSync(lab.ios.tunnelLog, "utf8").trim() || "no message"}. Ports ${lab.ports.api} and ${lab.ports.web} must be free on ${host}.`);
  say(`Ports ${lab.ports.api} and ${lab.ports.web} of ${host} now reach this lab's stack (ssh process ${pid})`);
  return pid;
}

export async function tunnelDown(lab) {
  const pid = recordedTunnel(lab);
  if (pid) {
    say(`Closing the tunnel (ssh process ${pid})`);
    process.kill(pid, "SIGTERM");
    for (let waited = 0; alive(pid) && waited < 10000; waited += 250) await sleep(250);
    if (alive(pid)) throw Error(`ssh process ${pid} is still alive`);
  }
  rmSync(lab.ios.tunnelPid, { force: true });
}
