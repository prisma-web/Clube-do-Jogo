import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { fetchEnabledOAuthProviders } from '@clube-do-jogo/data';
import type { OAuthProvider } from '@clube-do-jogo/domain';
import { getMobileSupabaseClient, getSupabaseConfig } from '@/platform';
import { appCallbackUrl } from './links';

let request: Promise<OAuthProvider[]> | undefined;

function loadProviders(): Promise<OAuthProvider[]> {
  const config = getSupabaseConfig();
  if (!config) return Promise.resolve([]);
  request ||= fetchEnabledOAuthProviders({ url: config.url, key: config.publishableKey }).catch(() => {
    request = undefined;
    return [];
  });
  return request;
}

export function useOAuthProviders(): OAuthProvider[] {
  const [providers, setProviders] = useState<OAuthProvider[]>([]);
  useEffect(() => {
    let active = true;
    void loadProviders().then((enabled) => {
      if (active) setProviders(enabled);
    });
    return () => {
      active = false;
    };
  }, []);
  return providers;
}

export async function startOAuth(provider: OAuthProvider, next: string): Promise<void> {
  const supabase = getMobileSupabaseClient();
  if (!supabase) throw new Error('unavailable');
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: appCallbackUrl(next), skipBrowserRedirect: true } });
  if (error || !data.url) throw error ?? new Error('unavailable');
  await Linking.openURL(data.url);
}
