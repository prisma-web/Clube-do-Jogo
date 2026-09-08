import { spawn } from "node:child_process";
import { resolve } from "node:path";
const cli = resolve("node_modules/.bin/supabase");
const workdir = resolve("infra/local-supabase");
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, [...args, "--workdir", workdir], {
      stdio: "inherit",
      shell: false,
    });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Supabase exited ${code}`)),
    );
  });
}
await run([
  "start",
  "--exclude",
  "studio,imgproxy,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta",
]);
const keepAlive = setInterval(() => {}, 30000);
async function stop() {
  clearInterval(keepAlive);
  await run(["stop"]);
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
