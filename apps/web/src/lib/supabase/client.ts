import { createBrowserClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { REALTIME_OPTIONS, type Database, type DataSupabaseClient } from "@clube-do-jogo/data";
import { scopedFetch } from "../club-scope";
let accountClient: DataSupabaseClient | undefined;
const scopedClients = new Map<string, DataSupabaseClient>();

export function createClient(clubId: string | null = null): DataSupabaseClient {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";

  const account = (accountClient ||= createBrowserClient<Database>(url, anonKey, {
    global: { fetch: scopedFetch(null) },
    realtime: REALTIME_OPTIONS,
  }));
  if (!clubId) return account;
  const cached = scopedClients.get(clubId);
  if (cached) return cached;
  const scoped = createSupabaseClient<Database>(url, anonKey, {
    accessToken: async () =>
      (await account.auth.getSession()).data.session?.access_token || null,
    global: { fetch: scopedFetch(clubId) },
    realtime: REALTIME_OPTIONS,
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
