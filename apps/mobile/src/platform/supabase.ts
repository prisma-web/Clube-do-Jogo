import { setupNativeUrlPolyfill } from './url-polyfill';

setupNativeUrlPolyfill();

import { AppState, type AppStateStatus } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { createClubScopedClient, scopedFetch, type Database, type DataSupabaseClient } from '@clube-do-jogo/data';
import { getSupabaseConfig } from './config';
import { nativeStorage } from './storage';

let mobileClient: DataSupabaseClient | null | undefined;
const clubClients = new Map<string, DataSupabaseClient>();

export function getMobileSupabaseClient(): DataSupabaseClient | null {
  if (mobileClient !== undefined) return mobileClient;
  const config = getSupabaseConfig();
  if (!config) {
    mobileClient = null;
    return mobileClient;
  }
  mobileClient = createClient<Database>(config.url, config.publishableKey, {
    auth: {
      storage: nativeStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: { fetch: scopedFetch(null) },
  });
  return mobileClient;
}

export function getMobileClubSupabaseClient(clubId: string | null): DataSupabaseClient | null {
  const account = getMobileSupabaseClient();
  const config = getSupabaseConfig();
  if (!account || !config || !clubId) return account;
  const cached = clubClients.get(clubId);
  if (cached) return cached;
  const scoped = createClubScopedClient(account, { url: config.url, key: config.publishableKey, clubId });
  clubClients.set(clubId, scoped);
  return scoped;
}

function refreshForState(client: DataSupabaseClient, state: AppStateStatus) {
  if (state === 'active') client.auth.startAutoRefresh();
  else client.auth.stopAutoRefresh();
}

export function bindSupabaseAppState(client: DataSupabaseClient) {
  refreshForState(client, AppState.currentState);
  const subscription = AppState.addEventListener('change', state => refreshForState(client, state));
  return () => {
    subscription.remove();
    client.auth.stopAutoRefresh();
  };
}

export function resetMobileSupabaseClientForTests() {
  mobileClient = undefined;
  clubClients.clear();
}
