import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readlinkSync } from "node:fs";
import { connect } from "node:net";

export function capture(command, args) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 }).trim();
}

export const names = (output) => output.split("\n").filter(Boolean);

export function listening(port) {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

export function processGroup(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]);
  } catch {
    return null;
  }
}

export function describe(pid) {
  try {
    return `pid ${pid} (${readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ").trim().slice(0, 120)})`;
  } catch {
    return `pid ${pid}`;
  }
}

export function recordedWeb(lab) {
  if (!existsSync(lab.pidFile)) return null;
  const pid = Number(readFileSync(lab.pidFile, "utf8").trim());
  if (!Number.isInteger(pid) || pid < 2) return null;
  try {
    const owned =
      processGroup(pid) === pid &&
      readlinkSync(`/proc/${pid}/cwd`) === lab.root &&
      readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").includes("infra/fullstack-local.mjs");
    return owned ? pid : null;
  } catch {
    return null;
  }
}

export function webListener(lab) {
  const pids = [...new Set([...capture("ss", ["-ltnpH", `sport = :${lab.ports.web}`]).matchAll(/pid=(\d+)/g)].map((match) => Number(match[1])))];
  if (pids.length > 1) throw Error(`Port ${lab.ports.web} (web) is held by ${pids.length} processes: ${pids.map(describe).join(", ")}.`);
  return pids[0] ?? null;
}

export function dockerHolders(port) {
  return names(capture("docker", ["ps", "--filter", `publish=${port}`, "--format", "{{.Names}}"]));
}

export async function checkPortsFree(lab) {
  for (const [name, port] of Object.entries(lab.ports)) {
    if (name === "web") continue;
    const foreign = dockerHolders(port).filter((holder) => !lab.containers.includes(holder));
    if (foreign.length) throw Error(`Port ${port} (${name}) is held by container ${foreign.join(", ")}, not this lab (${lab.projectId}).`);
    if (!dockerHolders(port).length && (await listening(port))) throw Error(`Port ${port} (${name}) is held by a process outside Docker.`);
  }
  if (await listening(lab.ports.web)) {
    const pid = webListener(lab);
    const ours = recordedWeb(lab);
    if (!pid) throw Error(`Port ${lab.ports.web} (web) is held by a process this user cannot see.`);
    if (!ours || processGroup(pid) !== ours) throw Error(`Port ${lab.ports.web} (web) is held by ${describe(pid)}, not this lab's web.`);
  }
}

export function assertOwnStack(lab) {
  for (const [name, port] of Object.entries(lab.ports)) {
    if (name === "web") continue;
    const holders = dockerHolders(port);
    if (holders.length !== 1 || !lab.containers.includes(holders[0]))
      throw Error(`Port ${port} (${name}) is held by ${holders.join(", ") || "nothing"}, not this lab (${lab.projectId}). Run npm run lab:up.`);
  }
  const pid = webListener(lab);
  const ours = recordedWeb(lab);
  if (!pid || !ours || processGroup(pid) !== ours)
    throw Error(`Port ${lab.ports.web} (web) is held by ${pid ? describe(pid) : "nothing"}, not this lab's web. Run npm run lab:up.`);
  return `ports ${Object.values(lab.ports).join(", ")} held by ${lab.projectId} and web process group ${ours}`;
}
