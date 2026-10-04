// One child at a time, bounded heap, durable checkpoints between ten games.
import { spawn } from "node:child_process";
import { readFile, appendFile, statfs, readdir } from "node:fs/promises";
import { resolve } from "node:path";
const dir = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
const targetIndex = process.argv.indexOf("--target-ready");
const targetReady = targetIndex < 0 ? Infinity : Number(process.argv[targetIndex + 1]);
if (!(targetReady === Infinity || (Number.isInteger(targetReady) && targetReady > 0)))
  throw new Error("--target-ready must be a positive integer");
let stopping = false,
  child;
let failures = 0;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopping = true;
    child?.kill("SIGTERM");
  });
while (!stopping) {
  const state = JSON.parse(
    await readFile(resolve(dir, "catalog.json"), "utf8"),
  );
  const ready = state.games.filter((game) => game.readiness === "ready").length;
  if (ready >= targetReady) {
    console.log(JSON.stringify({ targetReached: true, ready, targetReady }));
    break;
  }
  const pending = state.jobs.filter(
    (j) =>
      j.status === "queued" ||
      (j.status === "retry" && Date.parse(j.nextAttemptAt || "") <= Date.now()),
  );
  const requests = await readdir(resolve(dir, "requests")).catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  if (
    !pending.length &&
    !requests.some((n) => /^[a-f\d-]{36}\.json$/i.test(n))
  ) {
    const deferred = state.jobs
      .filter((j) => j.status === "retry")
      .map((j) => Date.parse(j.nextAttemptAt || ""))
      .filter(Number.isFinite);
    const due = Math.min(...deferred);
    if (due > Date.now() && due - Date.now() <= 15 * 60000) {
      console.log(
        JSON.stringify({ waitingForRetryUntil: new Date(due).toISOString() }),
      );
      while (!stopping && Date.now() < due)
        await new Promise((r) =>
          setTimeout(r, Math.min(1000, due - Date.now())),
        );
      continue;
    }
    console.log(
      JSON.stringify({
        complete: !deferred.length,
        deferredUntil: deferred.length ? new Date(due).toISOString() : null,
        stats: state.stats,
      }),
    );
    break;
  }
  const memory = await readFile("/proc/meminfo", "utf8");
  const available =
    Number(/MemAvailable:\s+(\d+)/.exec(memory)?.[1] || 0) * 1024;
  const disk = await statfs(dir);
  if (available < 1_500_000_000 || disk.bavail * disk.bsize < 1_000_000_000)
    throw new Error(
      "Paused: less than 1.5GB memory or 1GB disk headroom; rerun to resume",
    );
  console.log(
    JSON.stringify({
      pending: pending.length,
      stats: state.stats,
      availableMB: Math.round(available / 1e6),
    }),
  );
  const code = await new Promise((done, reject) => {
    child = spawn(
      process.execPath,
      [
        "--max-old-space-size=256",
        "scripts/catalog-mvp/build.mjs",
        "collect",
        "--limit",
        String(Math.min(10, targetReady - ready)),
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, CATALOG_LOCAL_DIR: dir },
      },
    );
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (bytes) => {
        process.stdout.write(bytes);
        void appendFile(resolve(dir, "batch.log"), bytes).catch(() => {});
      });
    child.once("error", reject);
    child.once("exit", done);
  });
  if (stopping) break;
  if (code !== 0) {
    const checkpoint = JSON.parse(
      await readFile(resolve(dir, "catalog.json"), "utf8"),
    );
    const cooldown = Math.max(
      0,
      ...Object.values(checkpoint.cooldowns || {})
        .map((v) => Date.parse(v) - Date.now())
        .filter(Number.isFinite),
    );
    if (!cooldown || ++failures > 6)
      throw new Error(
        `Batch paused after worker exit ${code}; checkpoints retained`,
      );
    const until = Date.now() + Math.max(cooldown, 60000);
    console.log(
      JSON.stringify({
        waitingForSourceUntil: new Date(until).toISOString(),
        failures,
      }),
    );
    while (!stopping && Date.now() < until)
      await new Promise((r) =>
        setTimeout(r, Math.min(1000, until - Date.now())),
      );
  } else failures = 0;
}
