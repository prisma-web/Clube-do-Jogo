import { createClient } from "@supabase/supabase-js";
import type { Database } from "@clube-do-jogo/data";

/**
 * Extracts the token of an `Authorization: Bearer <token>` header (scheme is
 * case-insensitive). Returns null for a missing or malformed header.
 *
 * The proxy (`src/proxy.ts`) and route handlers (`lib/supabase/server.ts`) must agree on
 * which credential a request carries: any Authorization header selects the bearer
 * identity and never falls back to cookies. The proxy rejects gated API requests whose
 * header does not parse; `createBearerClient` sends no token for them (anonymous).
 */
export function bearerToken(authorization: string | null | undefined) {
  if (!authorization) return null;
  return /^Bearer\s+(\S+)\s*$/i.exec(authorization)?.[1] ?? null;
}

/** Cliente isolado por requisição, sempre com chave pública e RLS do usuário. */
export function createBearerClient(
  url: string,
  anonKey: string,
  authorization: string,
) {
  const token = bearerToken(authorization);

  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      // A rota valida este JWT (getClaims/getUser) antes de consultar dados. Um header
      // inválido não envia token e não pode recuperar a sessão por cookies.
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  });
}
