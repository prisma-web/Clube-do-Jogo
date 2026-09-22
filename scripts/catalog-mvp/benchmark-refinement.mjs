// One low-priority worker; incremental live report and recovery snapshot.
// Measures real local refinement, not a dry run. Never starts app/DB services.
import {
  readFile,
  writeFile,
  mkdir,
  copyFile,
  readdir,
  stat,
  statfs,
  rename,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { needsRefinement, portrait } from "./media.mjs";

const limit = Number(process.argv[2] || 250);
if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
  throw Error("Expected limit 1..1000");
const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const out = join(
  dir,
  "benchmarks",
  new Date().toISOString().replaceAll(":", "-"),
);
async function writeReport(name, value) {
  const path = join(out, name);
  await writeFile(path + ".tmp", JSON.stringify(value, null, 2));
  await rename(path + ".tmp", path);
}
await mkdir(out, { recursive: true });
await stat(join(dir, "worker.lock")).then(
  () => {
    throw Error("Worker already running");
  },
  (e) => {
    if (e.code !== "ENOENT") throw e;
  },
);
const before = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
await copyFile(join(dir, "catalog.json"), join(out, "before.json"));
const eligible = before.games.filter((g) => needsRefinement(g));
const selected = before.jobs
  .filter((j) => eligible.some((g) => g.id === j.id))
  .sort((a, b) => b.priority - a.priority)
  .slice(0, limit)
  .map((j) => j.id);
const report = {
  startedAt: new Date().toISOString(),
  limit,
  eligible: eligible.length,
  selected,
  completed: 0,
  coverImprovements: 0,
  newTrailers: 0,
  games: [],
  peakWorkerRssBytesSampled: 0,
  minimumAvailableMemoryBytes: null,
  externalLlmCalls: 0,
  servicesStarted: 0,
};
const folderBytes = async (folder) => {
  let bytes = 0;
  for (const item of await readdir(folder, { withFileTypes: true })) {
    if (item.name === "benchmarks") continue;
    const p = join(folder, item.name);
    if (item.isDirectory()) bytes += await folderBytes(p);
    else if (item.isFile()) bytes += (await stat(p)).size;
  }
  return bytes;
};
report.catalogBytesBefore = await folderBytes(dir);
const started = Date.now();
let child,
  stopping = false,
  sampling = false;
async function sample() {
  if (sampling) return;
  sampling = true;
  try {
    report.monitorPeakRssBytes = process.resourceUsage().maxRSS * 1024;
    const memory = await readFile("/proc/meminfo", "utf8");
    const available =
      Number(/MemAvailable:\s+(\d+)/.exec(memory)?.[1] || 0) * 1024;
    report.minimumAvailableMemoryBytes = Math.min(
      report.minimumAvailableMemoryBytes ?? Infinity,
      available,
    );
    const disk = await statfs(dir);
    if (
      !stopping &&
      (available < 1_500_000_000 || disk.bavail * disk.bsize < 1_000_000_000)
    ) {
      stopping = true;
      report.pausedReason = "Less than 1.5GB memory or 1GB disk headroom";
      if (child) {
        const pids = (
          await readFile(
            `/proc/${child.pid}/task/${child.pid}/children`,
            "utf8",
          ).catch(() => "")
        )
          .trim()
          .split(/\s+/)
          .filter(Boolean);
        for (const pid of pids) process.kill(Number(pid), "SIGTERM");
      }
    }
    if (child) {
      const pids = (
        await readFile(
          `/proc/${child.pid}/task/${child.pid}/children`,
          "utf8",
        ).catch(() => "")
      )
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      for (const pid of pids) {
        const status = await readFile(`/proc/${pid}/status`, "utf8").catch(
          () => "",
        );
        const rss = Number(/VmHWM:\s+(\d+)/.exec(status)?.[1] || 0) * 1024;
        report.peakWorkerRssBytesSampled = Math.max(
          report.peakWorkerRssBytesSampled,
          rss,
        );
      }
    }
    report.elapsedSeconds = (Date.now() - started) / 1000;
    await writeReport("progress.json", report);
  } finally {
    sampling = false;
  }
}
await sample();
if (stopping) throw Error(report.pausedReason);
const timeFile = join(out, "resource-usage.json");
child = spawn(
  "nice",
  [
    "-n",
    "10",
    "/usr/bin/time",
    "-f",
    '{"wallSeconds":%e,"userCpuSeconds":%U,"systemCpuSeconds":%S,"maxRssKiB":%M,"majorPageFaults":%F,"swaps":%W}',
    "-o",
    timeFile,
    process.execPath,
    "--max-old-space-size=256",
    "scripts/catalog-mvp/build.mjs",
    "refine",
    "--limit",
    String(limit),
  ],
  {
    env: { ...process.env, CATALOG_LOCAL_DIR: dir },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    stopping = true;
    report.pausedReason = signal;
    const pids = (
      await readFile(
        `/proc/${child.pid}/task/${child.pid}/children`,
        "utf8",
      ).catch(() => "")
    )
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    for (const pid of pids)
      try {
        process.kill(Number(pid), signal);
      } catch {}
  });
let buffer = "",
  stderr = "";
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop();
  for (const line of lines) {
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (!value.refinement) continue;
    const r = value.refinement;
    report.completed++;
    report.coverImprovements += Number(r.coverChanged);
    report.newTrailers += Number(r.trailerChanged);
    report.games.push({ title: value.title, ...r, candidates: undefined });
    console.log(
      JSON.stringify({
        completed: report.completed,
        title: value.title,
        covers: report.coverImprovements,
        trailers: report.newTrailers,
        elapsedSeconds: Math.round((Date.now() - started) / 1000),
      }),
    );
  }
});
child.stderr.on("data", (b) => {
  stderr = (stderr + b).slice(-16000);
});
const timer = setInterval(() => {
  sample().catch((e) => {
    report.samplingError = e.message;
  });
}, 2000);
try {
  report.exitCode = await new Promise((done, reject) => {
    child.once("error", reject);
    child.once("exit", done);
  });
} finally {
  clearInterval(timer);
}
while (sampling) await new Promise((r) => setTimeout(r, 20));
child = null;
await sample();
const after = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
report.endedAt = new Date().toISOString();
report.requests = after.requests - before.requests;
report.receivedBytes = after.bytes - before.bytes;
report.catalogBytesAfter = await folderBytes(dir);
report.catalogGrowthBytes =
  report.catalogBytesAfter - report.catalogBytesBefore;
report.stderr = stderr;
const timeRaw = await readFile(timeFile, "utf8");
report.resources = JSON.parse(timeRaw.trim().split("\n").at(-1));
const unchanged = [
  "id",
  "qid",
  "title",
  "aliases",
  "description",
  "platforms",
  "genres",
  "release_year",
  "releases",
  "duration_hours",
  "average_rating",
];
report.unexpectedChanges = [];
for (const old of before.games) {
  const game = after.games.find((g) => g.id === old.id);
  for (const field of unchanged)
    if (JSON.stringify(old[field]) !== JSON.stringify(game?.[field]))
      report.unexpectedChanges.push({ id: old.id, field });
}
report.jobsUnchanged =
  JSON.stringify(before.jobs) === JSON.stringify(after.jobs);
report.verticalBefore = before.games.filter(
  (g) => g.image_url && portrait(g.provenance.cover),
).length;
report.verticalAfter = after.games.filter(
  (g) => g.image_url && portrait(g.provenance.cover),
).length;
report.trailersBefore = before.games.filter((g) => g.trailer_url).length;
report.trailersAfter = after.games.filter((g) => g.trailer_url).length;
report.complete =
  !report.exitCode &&
  report.completed === selected.length &&
  !report.pausedReason;
await writeReport("report.json", report);
console.log(
  JSON.stringify({
    output: out,
    ...report,
    games: undefined,
    selected: undefined,
  }),
);
if (
  !report.complete ||
  report.exitCode ||
  report.unexpectedChanges.length ||
  !report.jobsUnchanged
)
  process.exitCode = 1;
