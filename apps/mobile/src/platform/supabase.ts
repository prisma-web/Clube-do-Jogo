import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import { installWebCrypto } from './web-crypto';

const DIGESTS = { 'SHA-1': CryptoDigestAlgorithm.SHA1, 'SHA-256': CryptoDigestAlgorithm.SHA256, 'SHA-384': CryptoDigestAlgorithm.SHA384, 'SHA-512': CryptoDigestAlgorithm.SHA512 } as const;

installWebCrypto({ digest: (algorithm, data) => digest(DIGESTS[algorithm], data), getRandomValues });

import { AppState } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { createClubScopedClient, createSupabaseDataPort, REALTIME_OPTIONS, scopedFetch, type Database, type DataPort, type DataSupabaseClient } from '@clube-do-jogo/data';
import { getMobileCf } from './cf';
import { getSupabaseConfig } from './config';
import { secureSessionStorage } from './storage';

let mobileClient: DataSupabaseClient | null | undefined;
const clubClients = new Map<string, DataSupabaseClient>();

export function getMobileSupabaseClient(): DataSupabaseClient | null {
  if (mobileClient !== undefined) return mobileClient;
  const config = getMobileCf() ? null : getSupabaseConfig();
  if (!config) {
    mobileClient = null;
    return mobileClient;
  }
  mobileClient = createClient<Database>(config.url, config.publishableKey, {
    auth: {
      storage: secureSessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: { fetch: scopedFetch(null) },
    realtime: REALTIME_OPTIONS,
  });
  return mobileClient;
}

function getMobileClubSupabaseClient(clubId: string | null): DataSupabaseClient | null {
  const account = getMobileSupabaseClient();
  const config = getSupabaseConfig();
  if (!account || !config || !clubId) return account;
  const cached = clubClients.get(clubId);
  if (cached) return cached;
  const scoped = createClubScopedClient(account, { url: config.url, key: config.publishableKey, clubId });
  clubClients.set(clubId, scoped);
  return scoped;
}

function refreshForState(client: DataSupabaseClient, active: boolean) {
  if (active) client.auth.startAutoRefresh();
  else client.auth.stopAutoRefresh();
}

export function bindSupabaseAppState(client: DataSupabaseClient) {
  refreshForState(client, AppState.currentState === 'active');
  const subscription = AppState.addEventListener('change', state => refreshForState(client, state === 'active'));
  return () => {
    subscription.remove();
    client.auth.stopAutoRefresh();
  };
}

export function getMobileDataPort(clubId: string | null): DataPort | null {
  const cf = getMobileCf();
  if (cf) return cf.port(clubId);
  const client = getMobileClubSupabaseClient(clubId);
  return client ? createSupabaseDataPort(client) : null;
}

export function resetMobileSupabaseClientForTests() {
  mobileClient = undefined;
  clubClients.clear();
}
