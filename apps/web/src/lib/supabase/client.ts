import { createBrowserClient } from "@supabase/ssr";
import type { Database, DataSupabaseClient } from "@clube-do-jogo/data";
import { createSupabaseDataPort, type DataPort } from "@clube-do-jogo/data/port";
import { createClubScopedClient, REALTIME_OPTIONS, scopedFetch } from "@clube-do-jogo/data/club-scope";
import { webCf } from "@/lib/cf-ports";
let accountClient: DataSupabaseClient | undefined;
const scopedClients = new Map<string, DataSupabaseClient>();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";

export function createClient(): DataSupabaseClient {
  return (accountClient ||= createBrowserClient<Database>(url, anonKey, {
    global: { fetch: scopedFetch(null) },
    realtime: REALTIME_OPTIONS,
  }));
}

function clubClient(clubId: string): DataSupabaseClient {
  const cached = scopedClients.get(clubId);
  if (cached) return cached;
  const client = createClubScopedClient(createClient(), { url, key: anonKey, clubId });
  scopedClients.set(clubId, client);
  return client;
}

export function createDataPort(clubId: string | null = null): DataPort {
  const cf = webCf();
  if (cf) return cf.port(clubId);
  return createSupabaseDataPort(clubId ? clubClient(clubId) : createClient());
}
