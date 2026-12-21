import { existsSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { processGroup } from "../lib/ownership.mjs";

const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);

export function recordedWorker(lab) {
  const { pidFile, port, project } = lab.worker;
  if (!existsSync(pidFile)) return null;
  const pid = Number(readFileSync(pidFile, "utf8").trim());
  if (!Number.isInteger(pid) || pid < 2) return null;
  try {
    const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
    const owned =
      processGroup(pid) === pid &&
      readlinkSync(`/proc/${pid}/cwd`) === project &&
      args.some((arg) => arg.endsWith("/wrangler")) &&
      args.includes("dev") &&
      args[args.indexOf("--port") + 1] === String(port);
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

export async function workerDown(lab) {
  const pid = recordedWorker(lab);
  if (pid) {
    say(`Stopping the Worker's process group ${pid}`);
    process.kill(-pid, "SIGTERM");
    for (let waited = 0; groupAlive(pid) && waited < 15000; waited += 250) await sleep(250);
    if (groupAlive(pid)) {
      process.kill(-pid, "SIGKILL");
      for (let waited = 0; groupAlive(pid) && waited < 5000; waited += 250) await sleep(250);
    }
    if (groupAlive(pid)) throw Error(`The Worker's process group ${pid} is still alive`);
  }
  rmSync(lab.worker.pidFile, { force: true });
}
