import { createServerClient } from '@supabase/ssr';
import type { Database, DataSupabaseClient } from '@clube-do-jogo/data';
import { cookies, headers } from 'next/headers';
import { bearerToken, createBearerClient } from './bearer';

export function createVisitorClient(): DataSupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';
  return createBearerClient(url, anonKey, null);
}

export async function createClient(): Promise<DataSupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

  const authorization = (await headers()).get('authorization');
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
  const token = bearerToken((await headers()).get('authorization'));
  const { data, error } = await supabase.auth.getClaims(token ?? undefined);
  return !error && data?.claims?.sub ? data.claims : null;
}
