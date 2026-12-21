import assert from "node:assert/strict";
import { test } from "node:test";
import { crashReporterStuck, isDriverOf, stopDrivers, threadsInCrashSync } from "../ios/driver.mjs";

const OURS = "47ED9C53-1111-4222-8333-944455556666";
const OTHER = "47ED9C53-1111-4222-8333-944455556667";
const driver = (udid) =>
  `/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild test-without-building -xctestrun /var/folders/ab/T/${udid}123/maestro-driver-ios-config.xctestrun -destination id=${udid} -derivedDataPath /var/folders/ab/T/maestro_xctestrunner_xcodebuild_output9`;

test("ios driver: only Maestro's xcodebuild for this simulator is ours", () => {
  assert.equal(isDriverOf(OURS, driver(OURS)), true);
  assert.equal(isDriverOf(OURS, driver(OTHER)), false);
  assert.equal(isDriverOf(OURS, `xcodebuild test -destination id=${OURS}`), false);
  assert.equal(isDriverOf(OURS, `xcodebuild test-without-building -xctestrun other.xctestrun -destination id=${OURS}`), false);
  assert.equal(isDriverOf("not-a-udid", driver("not-a-udid")), false);
});

function fakeMac(processes) {
  const killed = [];
  let alive = [...processes];
  return {
    host: "mac",
    killed,
    read: (script) => (script.startsWith("ps ") ? alive.map(([pid, command]) => `${pid} 501 ${command}`).join("\n") : ""),
    run: (script) => {
      const pids = (/^kill -[A-Z]+ ((?:\d+ )*\d+)(?= |$)/.exec(script)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
      killed.push(...pids);
      alive = alive.filter(([pid]) => !pids.includes(pid));
    },
  };
}

test("ios driver: stopping leaves other simulators' drivers and other processes running", async () => {
  const mac = fakeMac([
    [101, driver(OURS)],
    [102, driver(OTHER)],
    [103, "/usr/libexec/testmanagerd"],
  ]);
  await stopDrivers(mac, OURS);
  assert.deepEqual(mac.killed, [101]);
});

test("ios driver: nothing to stop sends no signal", async () => {
  const mac = fakeMac([[102, driver(OTHER)]]);
  await stopDrivers(mac, OURS);
  assert.deepEqual(mac.killed, []);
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
