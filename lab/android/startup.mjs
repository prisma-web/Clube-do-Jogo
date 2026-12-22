import { writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { STARTUP, latencyStats } from "../audit/gates.mjs";
import { currentLab } from "../lib/lab.mjs";
import { measureCool, throttledBetween } from "../lib/thermal.mjs";
import { assertBuiltApkInstalled, assertOwnEmulator } from "./device.mjs";
import { device } from "./ui.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnEmulator(lab));
const { appId, serial, avd } = lab.android;
const app = device(serial);
const identity = assertBuiltApkInstalled(lab);

function sample() {
  app.shell("am", "force-stop", appId);
  const output = app.shell("am", "start", "-W", "-n", `${appId}/.MainActivity`);
  const time = /^TotalTime: (\d+)$/m.exec(output)?.[1];
  if (!/^Status: ok$/m.test(output) || !/^LaunchState: COLD$/m.test(output) || !time) throw Error(`not a cold start that reported its time:\n${output}`);
  return Number(time);
}

async function attempt() {
  const before = loadavg();
  const warmup = [];
  for (let i = 0; i < STARTUP.warmup; i++) warmup.push(sample());
  const samples = [];
  for (let i = 0; i < STARTUP.count; i++) samples.push(sample());
  return { before, after: loadavg(), warmup, samples };
}

const { cooldown, thermalThrottle, discardedAttempts, before, after, warmup, samples } = await measureCool(attempt, STARTUP.attempts);
app.shell("am", "force-stop", appId);
const result = {
  metric: "cold start to first frame, TotalTime reported by am start -W",
  unit: STARTUP.unit,
  count: samples.length,
  warmup: warmup.length,
  warmupSamples: warmup,
  samples,
  stats: latencyStats(samples),
  loadAverage: { before, after },
  cores: cpus().length,
  cooldown,
  discardedAttempts,
  thermalThrottle,
  throttled: throttledBetween(thermalThrottle.before, thermalThrottle.after),
  device: { serial, avd },
  ...identity,
  target: "release build on a headless x86_64 emulator, not a phone: these numbers compare lab runs, not devices",
  measuredAt: new Date().toISOString(),
};
writeFileSync(join(evidence, "android/startup.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ stats: result.stats, loadAverage: result.loadAverage, thermalThrottle: [thermalThrottle], throttled: result.throttled }));
