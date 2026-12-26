import { onlineManager } from '@tanstack/react-query';
import { createCfAuthPort, createCfDataPort, createCfRealtimeHub, type CfAuthPort, type CfDataPort, type RefreshTokenStore, type RenewalCodeStore } from '@clube-do-jogo/data';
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

export const CF_RENEWAL_CODE_KEY = 'clube-do-jogo:cf-renewal-code';

function renewalCodeStore(storage: NativeStorage, create: () => string): RenewalCodeStore {
  return {
    create,
    async update(change) {
      const stored = await storage.getItem(CF_RENEWAL_CODE_KEY);
      const next = change(stored);
      if (next !== null && next !== stored) await storage.setItem(CF_RENEWAL_CODE_KEY, next);
    },
  };
}

export interface MobileCfBackend {
  backend: CloudflareBackend;
  auth: CfAuthPort;
  port(clubId: string | null): CfDataPort;
}

export function createMobileCfBackend(backend: CloudflareBackend, options: { storage: NativeStorage; createCode: () => string; fetch?: typeof fetch }): MobileCfBackend {
  const auth = createCfAuthPort({
    baseUrl: backend.apiUrl,
    platform: 'mobile',
    refreshTokenStore: refreshTokenStore(options.storage),
    renewalCodes: renewalCodeStore(options.storage, options.createCode),
    fetch: options.fetch,
  });
  const realtime = createCfRealtimeHub({ baseUrl: backend.apiUrl, auth, fetch: options.fetch, onOnline: wake => onlineManager.subscribe(online => online && wake()) });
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
