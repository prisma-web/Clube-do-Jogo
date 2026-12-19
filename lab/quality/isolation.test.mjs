import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ambientEnvFiles, labEnv, labFor } from "../lib/lab.mjs";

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
