#!/usr/bin/env node
// Phone preview: a production build of this checkout (`next build` + `next start`), opened from a
// phone over Tailscale. Same local Supabase and file catalog as the dev server, but every
// browser-facing address is the tailnet one, so the phone never sees 127.0.0.1.
//
//   node scripts/phone-preview.mjs build    stop a running preview, build into apps/web/.next-phone
//   node scripts/phone-preview.mjs start    (re)start `next start` detached on 127.0.0.1:43130
//   node scripts/phone-preview.mjs up       build, then start
//   node scripts/phone-preview.mjs stop
//   node scripts/phone-preview.mjs status
//
// Host: PHONE_PREVIEW_HOST, else this machine's MagicDNS name (`tailscale status --json`).
// Ports: PHONE_PREVIEW_PORT (43130, local), PHONE_PREVIEW_WEB_HTTPS_PORT (8450) and
// PHONE_PREVIEW_SUPABASE_HTTPS_PORT (8451), served by `tailscale serve` (set up once, see
// docs/local-phone-preview.md). The opt-in is LOCAL_PREVIEW_BUILD (apps/web/src/lib/local-preview.ts).
import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const web = resolve(root, "apps/web");
const state = resolve(root, ".local/phone-preview");
const pidFile = resolve(state, "server.pid");
const logFile = resolve(state, "server.log");
const port = Number(process.env.PHONE_PREVIEW_PORT || 43130);
const webHttpsPort = Number(process.env.PHONE_PREVIEW_WEB_HTTPS_PORT || 8450);
const supabaseHttpsPort = Number(process.env.PHONE_PREVIEW_SUPABASE_HTTPS_PORT || 8451);
const distDir = ".next-phone";
const nextBin = resolve(root, "node_modules/next/dist/bin/next");

function tailnetHost() {
  if (process.env.PHONE_PREVIEW_HOST) return process.env.PHONE_PREVIEW_HOST.trim();
  try {
    const status = JSON.parse(execFileSync("tailscale", ["status", "--json"], { encoding: "utf8", timeout: 10_000 }));
    const name = String(status?.Self?.DNSName || "").replace(/\.$/, "");
    if (name.endsWith(".ts.net")) return name;
  } catch {
    /* reported below */
  }
  throw new Error("Defina PHONE_PREVIEW_HOST ou ative o MagicDNS do Tailscale nesta máquina.");
}

async function previewEnvironment() {
  // Local keys from `supabase status` (never an app .env, which may point at production).
  const { localEnvironment } = await import(resolve(root, "infra/local-supabase/environment.mjs"));
  const host = tailnetHost();
  // Picture uploads (MEDIA_*) when the local Storage runs: files in its bucket, served to the
  // phone through the Supabase address on the tailnet. Without it, avatars stay links.
  let media = {};
  const storage = await fetch("http://127.0.0.1:54381/storage/v1/status", { signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (storage?.ok) {
    const { ensureLocalBucket, localMediaEnv } = await import(resolve(root, "infra/media/local-storage.mjs"));
    media = localMediaEnv("clubedojogo-public", { publicBase: `https://${host}:${supabaseHttpsPort}` });
    await ensureLocalBucket(media.MEDIA_PUBLIC_BUCKET);
  }
  return {
    host,
    media: Boolean(media.MEDIA_PUBLIC_BUCKET),
    env: {
      ...process.env,
      ...localEnvironment(),
      ...media,
      NODE_ENV: "production",
      LOCAL_PREVIEW_BUILD: "1",
      NEXT_PUBLIC_LOCAL_PREVIEW_BUILD: "1",
      NEXT_PUBLIC_SUPABASE_URL: `https://${host}:${supabaseHttpsPort}`,
      NEXT_PUBLIC_SITE_URL: `https://${host}:${webHttpsPort}`,
      // The phone's address: lib/local-preview.ts lets it read local covers and catalog games.
      NEXT_ALLOWED_DEV_ORIGINS: host,
      NEXT_DIST_DIR: distDir,
      LOCAL_CATALOG_MVP: "false",
      CATALOG_SOURCE: "local-file",
      CATALOG_LOCAL_DIR: resolve(root, ".local/catalog-mvp"),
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
      // Never a Vercel environment (the opt-in refuses one).
      VERCEL: "",
      VERCEL_ENV: "",
    },
  };
}

const readPid = () => {
  try {
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    return Number.isInteger(pid) && pid > 1 ? pid : null;
  } catch {
    return null;
  }
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

function hasUserSystemd() {
  try {
    execFileSync("systemd-run", ["--user", "--scope", "--quiet", "--collect", "true"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function stop() {
  const pid = readPid();
  if (!pid || !alive(pid)) {
    rmSync(pidFile, { force: true });
    console.log("Prévia parada.");
    return;
  }
  // The server is its own process group leader (setsid): stop the group.
  process.kill(-pid, "SIGTERM");
  for (let i = 0; i < 50 && alive(pid); i++) await new Promise((r) => setTimeout(r, 100));
  if (alive(pid)) process.kill(-pid, "SIGKILL");
  rmSync(pidFile, { force: true });
  console.log(`Prévia parada (pid ${pid}).`);
}

async function build() {
  await stop();
  const { env } = await previewEnvironment();
  // `next build` with another distDir may rewrite these; keep their committed/local form.
  const kept = ["tsconfig.json", "next-env.d.ts"].map((file) => {
    const path = resolve(web, file);
    return [path, existsSync(path) ? readFileSync(path) : null];
  });
  try {
    execFileSync(process.execPath, ["--max-old-space-size=3072", nextBin, "build"], {
      cwd: web,
      env,
      stdio: "inherit",
    });
  } finally {
    for (const [path, content] of kept) if (content) writeFileSync(path, content);
  }
}

async function start() {
  if (!existsSync(resolve(web, distDir, "BUILD_ID")))
    throw new Error("Sem build da prévia: rode `node scripts/phone-preview.mjs build`.");
  await stop();
  const { env, host, media } = await previewEnvironment();
  mkdirSync(state, { recursive: true });
  const log = openSync(logFile, "a");
  const command = [
    process.execPath,
    "--max-old-space-size=1536",
    nextBin,
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ];
  // Launched from an agent or terminal session, the server would die with that session's cgroup
  // (the 502 after an agent restarts). A transient systemd user scope outlives it; systemd-run
  // execs the command, so the pid stays the server's.
  if (hasUserSystemd())
    command.unshift("systemd-run", "--user", "--scope", "--quiet", "--collect", `--unit=clube-phone-preview-${Date.now()}`);
  const child = spawn(command[0], command.slice(1), { cwd: web, env, detached: true, stdio: ["ignore", log, log] });
  closeSync(log);
  writeFileSync(pidFile, String(child.pid));
  child.unref();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (!alive(child.pid)) throw new Error(`A prévia saiu ao iniciar; veja ${logFile}.`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health?ready=1`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        console.log(`Prévia no ar: https://${host}:${webHttpsPort} (pid ${child.pid}, log ${logFile}).`);
        if (!media) console.log("Envio de fotos desligado: o Storage local não está rodando (docs/local-phone-preview.md).");
        return;
      }
    } catch {
      /* still starting */
    }
  }
  throw new Error(`A prévia não ficou pronta em 30 s; veja ${logFile}.`);
}

async function status() {
  const pid = readPid();
  const running = Boolean(pid && alive(pid));
  console.log(running ? `Servidor: rodando (pid ${pid}, 127.0.0.1:${port}).` : "Servidor: parado.");
  const built = existsSync(resolve(web, distDir, "BUILD_ID"));
  console.log(built ? `Build: ${resolve(web, distDir)}.` : "Build: nenhum.");
  if (running) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health?ready=1`, { signal: AbortSignal.timeout(5000) });
      console.log(`Saúde: ${response.status === 200 ? "pronta" : `HTTP ${response.status}`}.`);
    } catch {
      console.log("Saúde: sem resposta.");
    }
  }
  let host = null;
  try {
    host = tailnetHost();
  } catch (error) {
    console.log(error.message);
  }
  if (host) {
    try {
      const serve = execFileSync("tailscale", ["serve", "status"], { encoding: "utf8", timeout: 10_000 });
      for (const [https, local] of [
        [webHttpsPort, port],
        [supabaseHttpsPort, 54381],
      ]) {
        const ok = new RegExp(`:${https} [^\\n]*\\n\\|-- / +proxy http://127\\.0\\.0\\.1:${local}\\b`).test(serve);
        console.log(
          ok
            ? `Tailscale: https://${host}:${https} → 127.0.0.1:${local}.`
            : `Tailscale: falta \`sudo tailscale serve --bg --https=${https} http://127.0.0.1:${local}\`.`,
        );
      }
    } catch {
      console.log("Tailscale: não foi possível ler `tailscale serve status`.");
    }
  }
}

const commands = { build, start, stop, status, up: async () => (await build(), await start()) };
const command = commands[process.argv[2]];
if (!command) {
  console.error("Uso: node scripts/phone-preview.mjs build|start|up|stop|status");
  process.exit(2);
}
try {
  await command();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
