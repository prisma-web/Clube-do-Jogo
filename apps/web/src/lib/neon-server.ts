import { createNeonFetch, REST_TIMEOUT_MS, type Database, type DataSupabaseClient, type NeonDatabaseOptions } from "@clube-do-jogo/data";
import { createClient } from "@supabase/supabase-js";
import { cfBackend } from "./cf-backend";

const REST_PATH = /\/rest\/v1$/;
const CLIENT_KEY = "neon-data-api";
const SENDABLE_TOKEN = /^[\x21-\x7e]+$/;

function backend() {
  if (!cfBackend) throw new Error("The Neon Data API is only reachable in Cloudflare mode");
  return cfBackend;
}

function unscopedClient(dataApiUrl: string, options: Omit<NeonDatabaseOptions, "postgrestUrl">): DataSupabaseClient {
  return createClient<Database>(dataApiUrl.replace(REST_PATH, ""), CLIENT_KEY, {
    accessToken: async () => null,
    db: { timeout: REST_TIMEOUT_MS },
    global: { fetch: createNeonFetch({ ...options, postgrestUrl: dataApiUrl }) },
  });
}

export function requestDatabase(token: string | null): DataSupabaseClient {
  const { apiUrl, dataApiUrl } = backend();
  return unscopedClient(dataApiUrl, { cfApiBaseUrl: apiUrl, getAccessToken: async () => token });
}

export interface ServiceDatabase {
  key: string;
  client: DataSupabaseClient;
}

let service: ServiceDatabase | null = null;
let unusableKeyLogged = false;

export function serviceDatabase(): ServiceDatabase | null {
  const { dataApiUrl } = backend();
  const key = process.env.POSTGREST_SERVICE_ROLE_KEY;
  if (!key || !SENDABLE_TOKEN.test(key)) {
    if (!unusableKeyLogged)
      console.error(`POSTGREST_SERVICE_ROLE_KEY is ${key ? "not a token" : "not set"}: the server cannot reach the Neon Data API as service_role.`);
    unusableKeyLogged = true;
    return null;
  }
  unusableKeyLogged = false;
  if (service?.key !== key) service = { key, client: unscopedClient(dataApiUrl, { getAccessToken: async () => key }) };
  return service;
}
