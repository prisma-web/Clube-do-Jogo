import { spawn } from "node:child_process";
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "apps/web",
    "--hostname",
    "127.0.0.1",
    "--port",
    "43123",
  ],
  { stdio: "inherit", shell: false },
);
let stopping = false;
const stop = () => {
  stopping = true;
  child.kill("SIGTERM");
};
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
child.once("error", () => {
  process.exitCode = 1;
});
child.once("close", (code) => {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  process.exitCode = stopping ? 0 : (code ?? 0);
});
