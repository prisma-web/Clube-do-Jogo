import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simulatorDelete } from "../ios/device.mjs";
import { closeHop, crashReporterStuck, isDriverOf, maestroArguments, stopDrivers, threadsInCrashSync } from "../ios/driver.mjs";

const OURS = "47ED9C53-1111-4222-8333-944455556666";
const OTHER = "47ED9C53-1111-4222-8333-944455556667";
const driver = (udid) =>
  `/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild test-without-building -xctestrun /var/folders/ab/T/${udid}123/maestro-driver-ios-config.xctestrun -destination id=${udid} -derivedDataPath /var/folders/ab/T/maestro_xctestrunner_xcodebuild_output9`;

test("ios driver: only Maestro's xcodebuild for this simulator is ours", () => {
  assert.equal(isDriverOf(OURS, driver(OURS)), true);
  assert.equal(isDriverOf(OURS, driver(OURS).replace("Xcode.app", "Xcode 16.app")), true);
  assert.equal(isDriverOf(OURS, driver(OTHER)), false);
  assert.equal(isDriverOf(OURS, `xcodebuild test -destination id=${OURS}`), false);
  assert.equal(isDriverOf(OURS, `xcodebuild test-without-building -xctestrun other.xctestrun -destination id=${OURS}`), false);
  assert.equal(isDriverOf(OURS, `tail -f ${driver(OURS)}`), false);
  assert.equal(isDriverOf("not-a-udid", driver("not-a-udid")), false);
});

const FAST = { graceMs: 2, intervalMs: 1, pause: 0 };

function fakeMac(processes, { survives = [], simulators = [], psFails = false, sample = "" } = {}) {
  const signals = [];
  const scripts = [];
  let alive = [...processes];
  let devices = [...simulators];
  return {
    host: "mac",
    signals,
    scripts,
    read: (script) => {
      if (script.startsWith("ps ")) {
        if (psFails) throw Error("a command on mac exited 1");
        return alive.map(([pid, command]) => `${pid} 501 ${command}`).join("\n");
      }
      if (script.startsWith("xcrun simctl list")) return JSON.stringify({ devices: { "a.iOS-27": devices } });
      return script.startsWith("pgrep") ? "777" : sample;
    },
    run: (script) => {
      scripts.push(script);
      if (script.includes("simctl delete")) devices = [];
      const [, signal, list] = /^kill -([A-Z]+) ((?:\d+ )*\d+) /.exec(script) ?? [];
      if (!signal) return;
      const pids = list.split(" ").map(Number);
      signals.push([signal, ...pids]);
      alive = alive.filter(([pid]) => !pids.includes(pid) || survives.includes(signal));
    },
  };
}

test("ios driver: stopping leaves other simulators' drivers and other processes running", async () => {
  const mac = fakeMac([
    [101, driver(OURS)],
    [102, driver(OTHER)],
    [103, "/usr/libexec/testmanagerd"],
  ]);
  await stopDrivers(mac, OURS, FAST);
  assert.deepEqual(mac.signals, [["TERM", 101]]);
});

test("ios driver: nothing to stop sends no signal", async () => {
  const mac = fakeMac([[102, driver(OTHER)]]);
  await stopDrivers(mac, OURS, FAST);
  assert.deepEqual(mac.signals, []);
});

const SAMPLE = `Call graph:
    845 Thread_4022787   DispatchQueue_1: com.apple.main-thread  (serial)
    + 845 start  (in dyld) + 6000
    +   845 mach_msg2_trap  (in libsystem_kernel.dylib) + 8
    845 Thread_4022790   DispatchQueue_7: com.apple.testmanagerd.request
    + 845 OSASyncCrashReporter  (in OSAnalytics) + 120
    +   845 rc_sync_request  (in CrashReporterSupport) + 300
    +     845 mach_msg  (in libsystem_kernel.dylib) + 56
    845 Thread_4022791
    + 845 _pthread_wqthread  (in libsystem_pthread.dylib) + 288
`;

test("ios driver: a sample names the threads waiting in rc_sync_request", () => {
  assert.deepEqual([...threadsInCrashSync(SAMPLE)], ["Thread_4022790"]);
  assert.deepEqual([...threadsInCrashSync(SAMPLE.replace("rc_sync_request", "other_call"))], []);
});

function sampledMac(...samples) {
  let index = 0;
  return { host: "mac", read: (script) => (script.startsWith("pgrep") ? "777" : samples[Math.min(index++, samples.length - 1)]) };
}

test("ios driver: testmanagerd is stuck only when the same thread waits in both samples", async () => {
  assert.deepEqual(await crashReporterStuck(sampledMac(SAMPLE, SAMPLE), { pause: 0 }), { pid: 777, threads: 1 });
  assert.equal(await crashReporterStuck(sampledMac(SAMPLE, SAMPLE.replace("Thread_4022790", "Thread_9")), { pause: 0 }), null);
  assert.equal(await crashReporterStuck(sampledMac(SAMPLE.replace("rc_sync_request", "x")), { pause: 0 }), null);
  assert.equal(await crashReporterStuck(sampledMac("sample failed"), { pause: 0 }), null);
});

test("ios driver: one that ignores TERM is killed, and one that survives both or cannot be listed fails", async () => {
  const stubborn = fakeMac([[101, driver(OURS)]], { survives: ["TERM"] });
  await stopDrivers(stubborn, OURS, FAST);
  assert.deepEqual(stubborn.signals, [["TERM", 101], ["KILL", 101]]);
  await assert.rejects(stopDrivers(fakeMac([[101, driver(OURS)]], { survives: ["TERM", "KILL"] }), OURS, FAST), /still running on mac \(process 101\)/);
  await assert.rejects(stopDrivers(fakeMac([], { psFails: true }), OURS, FAST), /exited 1/);
});

test("ios driver: a sample's summary after the call graph names no thread", () => {
  assert.deepEqual([...threadsInCrashSync(`${SAMPLE.replace("rc_sync_request", "x")}\nTotal number in stack (recursive counted multiple, when >=5):\n        5       rc_sync_request\n`)], []);
});

test("ios hop 4: a failed run names the stuck crash reporter and stops the driver, and a cleanup failure does not replace it", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const mac = fakeMac([[101, driver(OURS)]], { sample: SAMPLE });
  await closeHop(mac, OURS, "cache/maestro-1", false, FAST);
  assert.deepEqual(mac.signals, [["TERM", 101]]);
  assert.match(errors.mock.calls[0].arguments[0], /Restart mac, then run again/);
  const immortal = () => fakeMac([[101, driver(OURS)]], { survives: ["TERM", "KILL"], sample: SAMPLE });
  await closeHop(immortal(), OURS, "cache/maestro-1", false, FAST);
  assert.match(errors.mock.calls.at(-1).arguments[0], /Cleaning up after the failed hop 4 also failed/);
  await assert.rejects(closeHop(immortal(), OURS, "cache/maestro-1", true, FAST), /still running/);
});

const maestro = (udid, runDir) => `/usr/bin/java -classpath /Users/x/.maestro/lib/* maestro.cli.AppKt ${maestroArguments(udid, runDir)} -e EMAIL=a@b ${runDir}/hop4.yaml`;

test("ios hop 4: a run left behind by a timeout is stopped, then its driver, and its folder goes last", async (t) => {
  t.mock.method(console, "error", () => {});
  const mac = fakeMac(
    [[100, maestro(OURS, "cache/maestro-1")], [101, driver(OURS)], [102, maestro(OURS, "cache/maestro-12")], [103, maestro(OTHER, "cache/maestro-1")]],
    { survives: ["TERM"] },
  );
  await closeHop(mac, OURS, "cache/maestro-1", false, FAST);
  assert.deepEqual(mac.signals, [["TERM", 100], ["KILL", 100], ["TERM", 101], ["KILL", 101]]);
  assert.equal(mac.scripts.at(-1), "rm -rf cache/maestro-1");
});

test("ios hop 4: a Maestro that cannot be stopped does not keep the driver alive", async (t) => {
  t.mock.method(console, "error", () => {});
  const mac = fakeMac([[100, maestro(OURS, "cache/maestro-1")], [101, driver(OURS)]], { survives: ["TERM", "KILL"] });
  await closeHop(mac, OURS, "cache/maestro-1", false, FAST);
  assert.ok(mac.signals.some(([, pid]) => pid === 101));
});

function iosLab(t) {
  const home = mkdtempSync(join(tmpdir(), "lab-ios-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const lab = { ios: { simulator: "clube-lab-test-ios", hostFile: join(home, "ios-host"), udidFile: join(home, "ios-udid") } };
  writeFileSync(lab.ios.hostFile, "mac\n");
  return lab;
}

test("ios lab:down: stops the driver of a recorded simulator that is already gone", async (t) => {
  const lab = iosLab(t);
  writeFileSync(lab.ios.udidFile, `${OURS}\n`);
  const mac = fakeMac([[101, driver(OURS)], [102, driver(OTHER)]]);
  await simulatorDelete(lab, () => mac, FAST);
  assert.deepEqual(mac.signals, [["TERM", 101]]);
  assert.equal(existsSync(lab.ios.udidFile), false);
});

test("ios lab:down: deletes the simulator even when its driver cannot be stopped, then fails", async (t) => {
  const lab = iosLab(t);
  const mac = fakeMac([[101, driver(OURS)]], { survives: ["TERM", "KILL"], simulators: [{ name: lab.ios.simulator, udid: OURS, state: "Booted" }] });
  await assert.rejects(simulatorDelete(lab, () => mac, FAST), /still running/);
  assert.ok(mac.scripts.some((script) => script.includes(`simctl delete ${OURS}`)));
  assert.equal(existsSync(lab.ios.hostFile), true);
});
