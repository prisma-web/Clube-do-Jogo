import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { localEnvironment } from "./local-supabase/environment.mjs";
const env = {
  ...process.env,
  ...localEnvironment(),
  LOCAL_CATALOG_MVP: "false",
  CATALOG_SOURCE: "local-file",
  CATALOG_LOCAL_DIR: resolve(".local/catalog-mvp"),
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:43122",
  // Every theme is selectable locally (reward themes included) so they can be reviewed.
  NEXT_PUBLIC_UNLOCK_ALL_THEMES: "true",
  NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK: "true",
  NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: "false",
  NEXT_PUBLIC_SHOW_COSMIC_BACKGROUND_VIEW: "false",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  TURNSTILE_SECRET_KEY: "",
  BILLING_ENABLED: "false",
  STRIPE_SECRET_KEY: "",
  STRIPE_WEBHOOK_SECRET: "",
  CATALOG_DATABASE_URL: "",
  NEXT_TELEMETRY_DISABLED: "1",
  LOCAL_LOW_MEMORY: "true",
};
const child = spawn(
  process.execPath,
  [
    "--max-old-space-size=1536",
    resolve("node_modules/next/dist/bin/next"),
    "dev",
    "--webpack",
    "--hostname",
    "127.0.0.1",
    "--port",
    "43122",
  ],
  { cwd: resolve("apps/web"), env, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.once("exit", (code) => process.exit(code ?? 0));
