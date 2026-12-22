import { createHash } from "node:crypto";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SERVICES = ["db", "kong", "auth", "rest", "realtime", "storage", "inbucket"];
export const EXCLUDED_SERVICES = "studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta";

export function labFor(checkout) {
  const root = realpathSync(checkout);
  const projectId = `clube-lab-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`;
  const home = join(root, ".local/lab");
  return {
    root,
    projectId,
    workdir: join(home, "supabase"),
    catalogDir: join(home, "catalog"),
    pidFile: join(home, "web.pid"),
    webLog: join(home, "web.log"),
    ports: { api: 54381, db: 54382, mail: 54384, web: 43122 },
    containers: SERVICES.map((service) => `supabase_${service}_${projectId}`),
    worker: {
      project: join(root, "apps/cf-api"),
      port: 43187,
      state: join(home, "wrangler"),
      pidFile: join(home, "worker.pid"),
    },
    catalog: {
      composeProject: `${projectId}-catalog`,
      container: `${projectId}-catalog-database-1`,
      port: 55482,
      url: "postgresql://clube_local:local-development-only@127.0.0.1:55482/catalog",
    },
    ios: {
      simulator: `${projectId}-ios`,
      deviceType: "iPhone 17",
      appId: "com.clubedojogo.mobile.next",
      scheme: "clubedojogo-next",
      tunnelPid: join(home, "ios-tunnel.pid"),
      tunnelLog: join(home, "ios-tunnel.log"),
      hostFile: join(home, "ios-host"),
      udidFile: join(home, "ios-udid"),
    },
    android: {
      avd: "clube-a16",
      consolePort: 5584,
      serial: "emulator-5584",
      appId: "com.clubedojogo.mobile.next",
      scheme: "clubedojogo-next",
      project: join(root, "apps/mobile"),
      apk: join(root, "apps/mobile/android/app/build/outputs/apk/release/app-release.apk"),
      prebuildStamp: join(home, "android-prebuild.json"),
      pidFile: join(home, "emulator.pid"),
      log: join(home, "emulator.log"),
    },
  };
}

export function dbContainer(lab) {
  return `supabase_db_${lab.projectId}`;
}

export function webUrl(lab) {
  return `http://127.0.0.1:${lab.ports.web}`;
}

export const PASSED_THROUGH = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "TZ",
  "TMPDIR",
  "TERM",
  "CI",
  "XDG_RUNTIME_DIR",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
  "DOCKER_HOST",
  "DOCKER_CONFIG",
  "DOCKER_CONTEXT",
  "SSH_AUTH_SOCK",
  "LAB_IOS_HOST",
  "JAVA_HOME",
  "ANDROID_HOME",
  "ANDROID_AVD_HOME",
  "PLAYWRIGHT_CHROMIUM_PATH",
  "PLAYWRIGHT_BROWSERS_PATH",
  "EVIDENCE",
  "LAB_RUN_ID",
];
const NEXT_ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"];

export function ambientEnvFiles(root) {
  return NEXT_ENV_FILES.map((name) => `apps/web/${name}`).filter((path) => existsSync(join(root, path)));
}

export function workerEnvFiles(root) {
  const dir = join(root, "apps/cf-api");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^\.(dev\.vars|env)/.test(name) && name !== ".env.example")
    .sort()
    .map((name) => `apps/cf-api/${name}`);
}

export async function runEvery(stages) {
  const failures = [];
  for (const { name, run } of stages) {
    try {
      await run();
    } catch (error) {
      failures.push({ name, message: error.message });
    }
  }
  return failures;
}

export function blocksReset(failures) {
  return failures.filter(({ name }) => name !== "simulator");
}

export function labEnv(lab, source = process.env) {
  return {
    ...Object.fromEntries(PASSED_THROUGH.filter((name) => source[name] !== undefined).map((name) => [name, source[name]])),
    CLUBE_SUPABASE_WORKDIR: lab.workdir,
    CATALOG_LOCAL_DIR: lab.catalogDir,
  };
}

export const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function currentLab() {
  return labFor(repositoryRoot);
}
