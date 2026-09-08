import { createBrowserClient } from "@supabase/ssr";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { scopedFetch } from "../club-scope";
let accountClient: SupabaseClient | undefined;
const scopedClients = new Map<string, SupabaseClient>();

export function createClient(clubId: string | null = null) {
  // Evitar erros em tempo de build se as variáveis de ambiente não estiverem definidas
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";

  const account = (accountClient ||= createBrowserClient(url, anonKey, {
    global: { fetch: scopedFetch(null) },
  }));
  if (!clubId) return account;
  const cached = scopedClients.get(clubId);
  if (cached) return cached;
  const scoped = createSupabaseClient(url, anonKey, {
    accessToken: async () =>
      (await account.auth.getSession()).data.session?.access_token || null,
    global: { fetch: scopedFetch(clubId) },
  });
  const client = new Proxy(scoped, {
    get(target, property) {
      if (property === "auth") return account.auth;
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  scopedClients.set(clubId, client);
  return client;
}
