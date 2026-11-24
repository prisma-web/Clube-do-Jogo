import { setupNativeUrlPolyfill } from './url-polyfill';

setupNativeUrlPolyfill();

import { AppState, type AppStateStatus } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createClubScopedClient, scopedFetch } from '@clube-do-jogo/data';
import { getSupabaseConfig } from './config';
import { nativeStorage } from './storage';

let mobileClient: SupabaseClient | null | undefined;
const clubClients = new Map<string, SupabaseClient>();

export function getMobileSupabaseClient(): SupabaseClient | null {
  if (mobileClient !== undefined) return mobileClient;
  const config = getSupabaseConfig();
  if (!config) {
    mobileClient = null;
    return mobileClient;
  }
  mobileClient = createClient(config.url, config.publishableKey, {
    auth: {
      storage: nativeStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    // The account client never touches club tables: those go through getMobileClubSupabaseClient.
    global: { fetch: scopedFetch(null) },
  });
  return mobileClient;
}

/**
 * The account client pinned to one club: club tables (votes, cycles, comments, history) only ever
 * read and write that club's rows, while auth and personal tables behave as on the account client.
 * Without a club it returns the account client, whose club-table requests are refused.
 */
export function getMobileClubSupabaseClient(clubId: string | null): SupabaseClient | null {
  const account = getMobileSupabaseClient();
  const config = getSupabaseConfig();
  if (!account || !config || !clubId) return account;
  const cached = clubClients.get(clubId);
  if (cached) return cached;
  const scoped = createClubScopedClient(account, { url: config.url, key: config.publishableKey, clubId });
  clubClients.set(clubId, scoped);
  return scoped;
}

function refreshForState(client: SupabaseClient, state: AppStateStatus) {
  if (state === 'active') client.auth.startAutoRefresh();
  else client.auth.stopAutoRefresh();
}

export function bindSupabaseAppState(client: SupabaseClient) {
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
