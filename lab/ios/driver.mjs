import { setTimeout as sleep } from "node:timers/promises";

const say = (message) => console.log(`[lab ${new Date().toISOString()}] ${message}`);
const UDID = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/;

const DRIVER = /^(?:\/(?:(?! [-/]).)*\/)?xcodebuild test-without-building /;

export const isDriverOf = (udid, command) =>
  UDID.test(udid) && DRIVER.test(command) && command.includes("/maestro-driver-ios-config.xctestrun ") && `${command} `.includes(` -destination id=${udid} `);

export const maestroArguments = (udid, runDir) => `--device ${udid} test --test-output-dir ${runDir}`;

function matching(mac, matches) {
  return mac
    .read("ps -axww -o pid=,uid=,command= | awk -v u=$(id -u) '$2 == u'")
    .split("\n")
    .map((line) => /^\s*(\d+)\s+\d+\s+(.*)$/.exec(line))
    .filter((match) => match && matches(match[2]))
    .map((match) => Number(match[1]));
}

async function stop(mac, what, matches, { graceMs = 10000, intervalMs = 1000 } = {}) {
  let pids = matching(mac, matches);
  if (!pids.length) return;
  say(`Stopping ${what} on ${mac.host} (process ${pids.join(", ")})`);
  mac.run(`kill -TERM ${pids.join(" ")} 2>/dev/null || true`);
  for (let waited = 0; (pids = matching(mac, matches)).length && waited < graceMs; waited += intervalMs) await sleep(intervalMs);
  if (!pids.length) return;
  mac.run(`kill -KILL ${pids.join(" ")} 2>/dev/null || true`);
  await sleep(intervalMs);
  pids = matching(mac, matches);
  if (pids.length) throw Error(`${what} is still running on ${mac.host} (process ${pids.join(", ")})`);
}

export const stopDrivers = (mac, udid, options) => stop(mac, `Maestro's iOS driver for ${udid}`, (command) => isDriverOf(udid, command), options);

export function threadsInCrashSync(sample) {
  const threads = new Set();
  let thread = null;
  for (const line of sample.split(/^Total number in stack/m)[0].split("\n")) {
    const header = /^\s+\d+\s+(Thread_\d+)/.exec(line);
    if (header) thread = header[1];
    else if (thread && line.includes("rc_sync_request")) threads.add(thread);
  }
  return threads;
}

export async function crashReporterStuck(mac, { pause = 20000 } = {}) {
  try {
    const pid = Number(mac.read("pgrep -u $(id -u) -f '^/usr/libexec/testmanagerd' | head -1 || true"));
    if (!pid) return null;
    const sample = () => {
      const text = mac.read(`sample ${pid} 1 -mayDie -file /dev/stdout 2>/dev/null || true`, { timeout: 60000 });
      if (!text.includes("Call graph")) throw Error("sample failed");
      return threadsInCrashSync(text);
    };
    const first = sample();
    if (!first.size) return null;
    await sleep(pause);
    const stuck = [...sample()].filter((thread) => first.has(thread));
    return stuck.length ? { pid, threads: stuck.length } : null;
  } catch (error) {
    console.error(`[lab] Could not check whether ${mac.host}'s crash reporter is stuck: ${error.message}`);
    return null;
  }
}

export function crashReporterAdvice(host, { pid, threads }) {
  return [
    `testmanagerd on ${host} (process ${pid}) has ${threads} thread(s) waiting in rc_sync_request for ReportCrash in two samples 20 s apart.`,
    "While ReportCrash does not answer, no XCTest driver starts, so Maestro reports the iOS driver as not ready. Running again will not help and leaves one more stuck thread.",
    `Restart ${host}, then run again. Stopping testmanagerd or ReportCrash did not clear it on 2026-12-19; a restart did.`,
  ].join("\n");
}

export async function closeHop(mac, udid, runDir, passed, options) {
  if (!passed) {
    const stuck = await crashReporterStuck(mac, options);
    if (stuck) console.error(crashReporterAdvice(mac.host, stuck));
  }
  const failures = [];
  const attempt = async (step) => {
    try {
      await step();
    } catch (error) {
      failures.push(error.message);
    }
  };
  await attempt(() => stop(mac, "Maestro", (command) => `${command} `.includes(` ${maestroArguments(udid, runDir)} `), options));
  await attempt(() => stopDrivers(mac, udid, options));
  await attempt(() => mac.run(`rm -rf ${runDir}`));
  if (!failures.length) return;
  if (passed) throw Error(failures.join("; "));
  console.error(`[lab] Cleaning up after the failed hop 4 also failed: ${failures.join("; ")}`);
}
