import { createCfAuthPort, createCfDataPort, createCfRealtimeHub, type CfAuthPort, type CfDataPort, type RefreshTokenStore } from '@clube-do-jogo/data';
import type { CloudflareBackend } from '@clube-do-jogo/domain';
import type { NativeStorage } from './storage';

export const CF_REFRESH_TOKEN_KEY = 'clube-do-jogo:cf-refresh-token';

export function refreshTokenStore(storage: NativeStorage, key = CF_REFRESH_TOKEN_KEY): RefreshTokenStore {
  return {
    get: () => storage.getItem(key),
    set: token => storage.setItem(key, token),
    clear: () => storage.removeItem(key),
  };
}

export interface MobileCfBackend {
  backend: CloudflareBackend;
  auth: CfAuthPort;
  port(clubId: string | null): CfDataPort;
}

export function createMobileCfBackend(backend: CloudflareBackend, options: { storage: NativeStorage; fetch?: typeof fetch }): MobileCfBackend {
  const auth = createCfAuthPort({ baseUrl: backend.apiUrl, platform: 'mobile', refreshTokenStore: refreshTokenStore(options.storage), fetch: options.fetch });
  const realtime = createCfRealtimeHub({ baseUrl: backend.apiUrl, auth, fetch: options.fetch });
  const ports = new Map<string, CfDataPort>();
  return {
    backend,
    auth,
    port(clubId) {
      const key = clubId ?? '';
      const known = ports.get(key);
      if (known) return known;
      const created = createCfDataPort({ apiBaseUrl: backend.apiUrl, postgrestUrl: backend.dataApiUrl, platform: 'mobile', realtime, clubId, fetch: options.fetch });
      ports.set(key, created);
      return created;
    },
  };
}
