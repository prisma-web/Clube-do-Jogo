import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
const cli = resolve("node_modules/.bin/supabase");
const workdir = resolve("infra/local-supabase");
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, [...args, "--workdir", workdir], {
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    for (const stream of [child.stdout, child.stderr])
      createInterface({ input: stream }).on("line", (line) =>
        console.log(
          line
            .replace(
              /sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g,
              "[local key redacted]",
            )
            .replace(
              /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
              "[JWT redacted]",
            ),
        ),
      );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Supabase exited ${code}`)),
    );
  });
}
await run([
  "start",
  "--exclude",
  // storage-api stays: its S3 endpoint (/storage/v1/s3) stands in for the R2 media bucket
  // (docs/media-r2.md).
  "studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta",
]);
// Bring the schema to the current migrations, make sure the review account exists and fill
// the review clubs (accounts, cycles, votes, comments, libraries; see seed-review-data.mjs).
// Every step is idempotent and only ever touches the local stack.
for (const script of [
  ["--experimental-strip-types", "infra/app-db/bootstrap-local.ts"],
  ["infra/app-db/seed-catalog-preview.mjs"],
  ["infra/app-db/seed-review-data.mjs"],
]) {
  await new Promise((done, fail) => {
    const child = spawn(process.execPath, script, { stdio: "inherit" });
    child.once("error", fail);
    child.once("exit", (code) =>
      code === 0 ? done() : fail(new Error(`${script.at(-1)} exited ${code}`)),
    );
  });
}
console.log("Local Supabase ready.");
const keepAlive = setInterval(() => {}, 30000);
async function stop() {
  clearInterval(keepAlive);
  await run(["stop"]);
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
