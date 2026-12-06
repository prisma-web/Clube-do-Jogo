import "server-only";
import { createAdminClient } from "./supabase/admin";

export type ServerSecretName = "catalog_database_url" | "cron_secret";

const known = new Map<ServerSecretName, string>();

export async function serverSecret(name: ServerSecretName): Promise<string | null> {
  const cached = known.get(name);
  if (cached) return cached;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("server_secret", { secret_name: name });
  if (error || !data) return null;
  known.set(name, data);
  return data;
}
