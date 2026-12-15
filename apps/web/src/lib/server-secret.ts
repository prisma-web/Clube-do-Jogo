import "server-only";
import { cfBackend } from "./cf-backend";
import { createAdminClient } from "./supabase/admin";

export type ServerSecretName = "catalog_database_url" | "cron_secret";

const VARIABLES: Readonly<Record<ServerSecretName, string>> = {
  catalog_database_url: "CATALOG_DATABASE_URL",
  cron_secret: "CRON_SECRET",
};

const known = new Map<ServerSecretName, string>();
const missingLogged = new Set<ServerSecretName>();

function logMissing(name: ServerSecretName) {
  const variable = VARIABLES[name];
  if (process.env[variable] || missingLogged.has(name)) return;
  missingLogged.add(name);
  console.error(`${variable} is not set: in Cloudflare mode there is no Vault to read it from.`);
}

export async function serverSecret(name: ServerSecretName): Promise<string | null> {
  if (cfBackend) {
    logMissing(name);
    return null;
  }
  const cached = known.get(name);
  if (cached) return cached;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("server_secret", { secret_name: name });
  if (error || !data) return null;
  known.set(name, data);
  return data;
}
