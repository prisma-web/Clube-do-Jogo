import { createServerClient } from '@supabase/ssr';
import type { Database, DataSupabaseClient } from '@clube-do-jogo/data';
import { cookies, headers } from 'next/headers';
import { cfBackend } from '../cf-backend';
import { requestDatabase } from '../neon-server';
import { requestIdentity } from '../request-identity';
import { bearerToken, createBearerClient } from './bearer';

export function createVisitorClient(): DataSupabaseClient {
  if (cfBackend) return requestDatabase(null);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';
  return createBearerClient(url, anonKey, null);
}

export async function createClient(): Promise<DataSupabaseClient> {
  const authorization = (await headers()).get('authorization');
  if (cfBackend) return requestDatabase(bearerToken(authorization));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';
  if (authorization !== null) return createBearerClient(url, anonKey, authorization);

  const cookieStore = await cookies();

  return createServerClient<Database>(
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
          }
        },
      },
    }
  );
}

export async function getRequestClaims(supabase: DataSupabaseClient) {
  const identity = await requestIdentity(await headers(), supabase);
  return identity && { sub: identity.userId, email: identity.email };
}
