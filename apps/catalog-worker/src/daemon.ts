import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
const stop = new AbortController();
const mode = process.argv[2] || "research";
if (!["research", "publish"].includes(mode))
  throw Error("Daemon mode must be research or publish");
let child: ReturnType<typeof spawn> | undefined;
const shutdown = () => {
  stop.abort();
  child?.kill("SIGTERM");
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
try {
  while (!stop.signal.aborted) {
    let pause = 30000;
    await new Promise<void>((resolve, reject) => {
      child = spawn(
        process.execPath,
        [
          "--experimental-strip-types",
          fileURLToPath(
            new URL(
              mode === "publish" ? "./publish-approved.ts" : "./cli.ts",
              import.meta.url,
            ),
          ),
          ...(mode === "publish" ? [] : ["run", "1"]),
        ],
        { stdio: "inherit", shell: false },
      );
      child.once("error", reject);
      child.once("close", (code) => {
        if (code === 75) pause = 30 * 60 * 1000;
        child = undefined;
        resolve();
      });
    });
    await delay(pause, undefined, { signal: stop.signal }).catch(() => {});
  }
} finally {
  process.removeListener("SIGINT", shutdown);
  process.removeListener("SIGTERM", shutdown);
}
