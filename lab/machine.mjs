import { execFileSync } from "node:child_process";
import { arch, cpus, freemem, hostname, loadavg, platform, release, totalmem } from "node:os";
import { currentLab } from "./lib/lab.mjs";

function probe(command, args) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }).trim();
  } catch {
    return null;
  }
}

const lab = currentLab();
console.log(
  JSON.stringify(
    {
      runId: process.env.LAB_RUN_ID ?? null,
      startedAt: new Date().toISOString(),
      host: hostname(),
      platform: platform(),
      release: release(),
      arch: arch(),
      cores: cpus().length,
      memory: { totalBytes: totalmem(), freeBytes: freemem() },
      loadAverage: loadavg(),
      node: process.version,
      docker: probe("docker", ["version", "--format", "{{.Server.Version}}"]),
      lab: { projectId: lab.projectId, ports: lab.ports, workerPort: lab.worker.port, containers: lab.containers },
    },
    null,
    2,
  ),
);
