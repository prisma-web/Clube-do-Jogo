import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { iosHost } from "../ios/remote.mjs";
import { ambientEnvFiles, labEnv, labFor, runEvery, workerEnvFiles } from "../lib/lab.mjs";

const scratch = mkdtempSync(join(tmpdir(), "lab-isolation-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

test("the lab environment carries the machine's basics and the lab's own paths, and nothing else from the shell", () => {
  const lab = labFor(scratch);
  const env = labEnv(lab, {
    PATH: "/usr/bin",
    HOME: "/home/someone",
    EVIDENCE: "/tmp/evidence",
    LAB_RUN_ID: "run",
    SUPABASE_ACCESS_TOKEN: "real",
    SUPABASE_SERVICE_ROLE_KEY: "real",
    NEXT_PUBLIC_SUPABASE_URL: "https://real.supabase.co",
    RESEND_API_KEY: "real",
    CLUBE_SUPABASE_WORKDIR: "/elsewhere",
    CATALOG_LOCAL_DIR: "/elsewhere",
  });
  assert.deepEqual(env, {
    PATH: "/usr/bin",
    HOME: "/home/someone",
    EVIDENCE: "/tmp/evidence",
    LAB_RUN_ID: "run",
    CLUBE_SUPABASE_WORKDIR: lab.workdir,
    CATALOG_LOCAL_DIR: lab.catalogDir,
  });
});

test("env files that next dev would load are named, the example is not", () => {
  const root = join(scratch, "checkout");
  mkdirSync(join(root, "apps/web"), { recursive: true });
  writeFileSync(join(root, "apps/web/.env.example"), "");
  assert.deepEqual(ambientEnvFiles(root), []);
  writeFileSync(join(root, "apps/web/.env.local"), "RESEND_API_KEY=real\n");
  writeFileSync(join(root, "apps/web/.env.development"), "");
  assert.deepEqual(ambientEnvFiles(root), ["apps/web/.env.local", "apps/web/.env.development"]);
});

test("files wrangler dev would load for the Worker are named, the example is not", () => {
  const root = join(scratch, "worker-checkout");
  mkdirSync(join(root, "apps/cf-api"), { recursive: true });
  writeFileSync(join(root, "apps/cf-api/.env.example"), "");
  writeFileSync(join(root, "apps/cf-api/wrangler.jsonc"), "{}");
  assert.deepEqual(workerEnvFiles(root), []);
  for (const name of [".dev.vars", ".dev.vars.staging", ".env", ".env.local"]) writeFileSync(join(root, "apps/cf-api", name), "POSTGREST_APIKEY=real\n");
  assert.deepEqual(workerEnvFiles(root), ["apps/cf-api/.dev.vars", "apps/cf-api/.dev.vars.staging", "apps/cf-api/.env", "apps/cf-api/.env.local"]);
});

test("every stage of a teardown runs even when earlier ones fail, and the failures come back by name", async () => {
  const ran = [];
  const failures = await runEvery([
    { name: "emulator", run: async () => ran.push("emulator") },
    { name: "simulator", run: async () => { ran.push("simulator"); throw Error("ssh: connect to host mac: Operation timed out"); } },
    { name: "web", run: () => { ran.push("web"); throw Error("still alive"); } },
    { name: "supabase", run: async () => ran.push("supabase") },
  ]);
  assert.deepEqual(ran, ["emulator", "simulator", "web", "supabase"]);
  assert.deepEqual(failures, [
    { name: "simulator", message: "ssh: connect to host mac: Operation timed out" },
    { name: "web", message: "still alive" },
  ]);
});

test("the iOS host must be a plain host name that cannot pass for an option", () => {
  assert.equal(iosHost({ LAB_IOS_HOST: "macbook-2.tail.ts.net" }), "macbook-2.tail.ts.net");
  for (const bad of ["-oProxyCommand=id", "--rsh=sh", "mac host", "mac;id", "", undefined]) assert.throws(() => iosHost({ LAB_IOS_HOST: bad }), /LAB_IOS_HOST/, String(bad));
});
