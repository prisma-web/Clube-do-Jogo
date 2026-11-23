import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bearerToken, createBearerClient } from './bearer';

export async function createClient() {
  // Evitar erros em tempo de build se as variáveis de ambiente não estiverem definidas
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

  const authorization = (await headers()).get('authorization');
  if (authorization !== null) return createBearerClient(url, anonKey, authorization);

  const cookieStore = await cookies();

  return createServerClient(
    url,
    anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // O método setAll pode ser chamado a partir de um Server Component
            // onde cookies não podem ser modificados. Ignora para evitar quebra.
          }
        },
      },
    }
  );
}

/**
 * The caller's verified JWT claims (`sub` is the user id), or null. API routes behind the proxy
 * already passed `getClaims` + `api_gate` (session_assured, MFA, rate limit) there; this re-reads
 * the identity locally (JWKS, no Auth round trip) without repeating those checks. Bearer clients
 * keep no session, so their token is passed explicitly. (`lib/request-user.ts` `requestUserId` is
 * the id-only form of the same check.)
 */
export async function getRequestClaims(supabase: SupabaseClient) {
  const token = bearerToken((await headers()).get('authorization'));
  const { data, error } = await supabase.auth.getClaims(token ?? undefined);
  return !error && data?.claims?.sub ? data.claims : null;
}
