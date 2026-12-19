import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { exportJWK, generateKeyPair } from "jose";
import { WORKER_CASES } from "../audit/gates.mjs";
import { currentLab, labEnv, webUrl, workerEnvFiles } from "../lib/lab.mjs";
import { listening } from "../lib/ownership.mjs";
import { workerDown } from "./process.mjs";

const { EVIDENCE: evidence, LAB_RUN_ID: runId } = process.env;
if (!evidence || !runId) throw Error("EVIDENCE and LAB_RUN_ID must be set; run through npm run lab:verify");
const lab = currentLab();
const { project, port, state } = lab.worker;
const dir = join(evidence, "worker");
mkdirSync(dir, { recursive: true });
const ambient = workerEnvFiles(lab.root);
if (ambient.length)
  throw Error(`wrangler dev would load ${ambient.join(", ")}. The lab's Worker runs only on values made for the run: move those files away, or run it from a checkout without them.`);
await workerDown(lab);
if (await listening(port)) throw Error(`Port ${port} (Worker) is held by something else. The lab starts and stops its own Worker inside this step.`);

const { privateKey } = await generateKeyPair("ES256", { extractable: true });
const jwk = { ...(await exportJWK(privateKey)), kid: `lab-${runId}`, alg: "ES256" };
const wrangler = join(lab.root, "node_modules/.bin/wrangler");
const env = { ...labEnv(lab), WRANGLER_SEND_METRICS: "false", CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false", CI: "1" };
rmSync(state, { recursive: true, force: true });

const migrate = spawnSync(wrangler, ["d1", "migrations", "apply", "OPS_DB", "--local", "--persist-to", state], { cwd: project, env, encoding: "utf8" });
console.log(`${migrate.stdout}${migrate.stderr}`.trim());
if (migrate.status !== 0) throw Error(`wrangler d1 migrations apply exited ${migrate.status}`);

const origin = `http://127.0.0.1:${port}`;
const vars = { JWT_ISSUER: origin, WEB_ORIGIN: webUrl(lab) };
const log = openSync(join(dir, "wrangler.log"), "w");
const child = spawn(
  wrangler,
  [
    "dev",
    "--local",
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--inspector-port",
    "0",
    "--persist-to",
    state,
    "--show-interactive-dev-session=false",
    "--var",
    `JWT_SIGNING_KEY:${JSON.stringify(jwk)}`,
    ...Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`]),
    "--var",
    "GOOGLE_CLIENT_ID:lab-not-a-client",
    "--var",
    "GOOGLE_CLIENT_SECRET:lab-not-a-secret",
  ],
  { cwd: project, env, detached: true, stdio: ["ignore", log, log] },
);
writeFileSync(lab.worker.pidFile, `${child.pid}\n`);
const exited = new Promise((resolve) => child.once("exit", resolve));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.once(signal, () => {
    workerDown(lab).finally(() => process.exit(1));
  });

async function stop() {
  await workerDown(lab);
  if (child.exitCode === null && child.signalCode === null) await Promise.race([exited, sleep(5000)]);
}

let failure = null;
const cases = [];
try {
  const deadline = Date.now() + 120000;
  for (;;) {
    if (child.exitCode !== null) throw Error(`wrangler dev exited ${child.exitCode} before the Worker answered; see worker/wrangler.log`);
    try {
      if ((await fetch(`${origin}/health`, { signal: AbortSignal.timeout(3000) })).ok) break;
    } catch {
      if (Date.now() > deadline) throw Error("the Worker did not answer /health within 120s; see worker/wrangler.log");
    }
    await sleep(500);
  }
  for (const expected of WORKER_CASES) {
    const response = await fetch(`${origin}${expected.path}`, {
      method: expected.method,
      headers: expected.method === "POST" ? { "content-type": "application/json" } : {},
      body: expected.method === "POST" ? JSON.stringify({ email: `e2e-${runId}-worker@local.test` }) : undefined,
    });
    const item = { name: expected.name, method: expected.method, path: expected.path, status: response.status, body: await response.json() };
    cases.push(item);
    console.log(`${item.method} ${item.path} -> ${item.status} (expected ${expected.status}) ${JSON.stringify(item.body).slice(0, 200)}`);
  }
} catch (error) {
  failure = error;
} finally {
  await stop();
}

const published = cases.find((item) => item.name === "jwks")?.body?.keys?.[0] ?? {};
const problems = [];
if (failure) problems.push(failure.message);
for (const expected of WORKER_CASES) {
  const got = cases.find((item) => item.name === expected.name);
  if (got?.status !== expected.status) problems.push(`${expected.name} answered ${got?.status}, expected ${expected.status}`);
}
if (published.x !== jwk.x || published.y !== jwk.y || published.kid !== jwk.kid) problems.push("the Worker did not publish the public half of the key this step gave it");
if (await listening(port)) problems.push(`port ${port} is still held after the Worker was stopped`);
writeFileSync(
  join(dir, "summary.json"),
  JSON.stringify({ runtime: "workerd through wrangler dev --local, D1 on disk in .local/lab/wrangler", origin, vars, signingKey: { kid: jwk.kid, x: jwk.x, y: jwk.y }, cases, stopped: !(await listening(port)), problems }, null, 2) + "\n",
);
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`${cases.length} Worker routes answered as expected and the Worker published the lab's key`);
