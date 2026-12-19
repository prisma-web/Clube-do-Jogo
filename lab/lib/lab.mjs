import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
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
  };
}

export function dbContainer(lab) {
  return `supabase_db_${lab.projectId}`;
}

export function webUrl(lab) {
  return `http://127.0.0.1:${lab.ports.web}`;
}

export function labEnv(lab) {
  return {
    ...process.env,
    CLUBE_SUPABASE_WORKDIR: lab.workdir,
    CATALOG_LOCAL_DIR: lab.catalogDir,
  };
}

export const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function currentLab() {
  return labFor(repositoryRoot);
}
