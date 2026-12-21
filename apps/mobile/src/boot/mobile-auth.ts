import { AppState } from 'react-native';
import { bindSupabaseAppState, getMobileCf, getMobileSupabaseClient, getSupabaseConfig, secureSessionStorage, signOutCurrentDevice } from '@/platform';
import { cloudflareAuthSource, supabaseAuthSource, type AuthSource } from './auth-source';
import { authStorageKey, readStoredAuthUser } from './session-restore';

let source: AuthSource | null | undefined;

export function getMobileAuthSource(): AuthSource | null {
  if (source !== undefined) return source;
  const cf = getMobileCf();
  if (cf) {
    source = cloudflareAuthSource(cf.auth, AppState);
    return source;
  }
  const client = getMobileSupabaseClient();
  if (!client) {
    source = null;
    return source;
  }
  const config = getSupabaseConfig();
  const storageKey = config ? authStorageKey(config.url) : null;
  source = supabaseAuthSource(client, {
    bindAppState: bindSupabaseAppState,
    storedUser: async () => (storageKey ? readStoredAuthUser(await secureSessionStorage.getItem(storageKey).catch(() => null)) : null),
    signOut: signOutCurrentDevice,
  });
  return source;
}
