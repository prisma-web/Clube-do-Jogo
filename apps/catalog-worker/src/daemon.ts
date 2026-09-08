import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
const stop = new AbortController();
let child: ReturnType<typeof spawn> | undefined;
const shutdown = () => {
  stop.abort();
  child?.kill("SIGTERM");
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
try {
  while (!stop.signal.aborted) {
    await new Promise<void>((resolve, reject) => {
      child = spawn(
        process.execPath,
        [
          "--experimental-strip-types",
          fileURLToPath(new URL("./cli.ts", import.meta.url)),
          "run",
          "1",
        ],
        { stdio: "inherit", shell: false },
      );
      child.once("error", reject);
      child.once("close", () => {
        child = undefined;
        resolve();
      });
    });
    await delay(30000, undefined, { signal: stop.signal }).catch(() => {});
  }
} finally {
  process.removeListener("SIGINT", shutdown);
  process.removeListener("SIGTERM", shutdown);
}
