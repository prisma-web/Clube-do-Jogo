import { createClient } from "@supabase/supabase-js";
import type { Database } from "@clube-do-jogo/data";

export function bearerToken(authorization: string | null | undefined) {
  if (!authorization) return null;
  return /^Bearer\s+(\S+)\s*$/i.exec(authorization)?.[1] ?? null;
}

export function createBearerClient(
  url: string,
  anonKey: string,
  authorization: string | null,
) {
  const token = bearerToken(authorization);

  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  });
}
