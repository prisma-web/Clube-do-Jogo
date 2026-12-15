import type { DataPort } from '../port';
import { createCfAuthPort, type CfAuthPlatform, type CfAuthPort, type RefreshTokenStore } from './cf-auth';
import { createCfRealtimeHub, type CfRealtimeHub, type RealtimeSocketFactory } from './cf-realtime';
import { createNeonDatabasePort } from './neon-postgrest';

export type CfDataPortOptions = {
  apiBaseUrl: string;
  postgrestUrl: string;
  platform: CfAuthPlatform;
  refreshTokenStore?: RefreshTokenStore;
  clubId?: string | null;
  apikey?: string;
  fetch?: typeof fetch;
  WebSocket?: RealtimeSocketFactory;
} & ({ auth?: CfAuthPort; realtime?: never } | { realtime: CfRealtimeHub; auth?: never });

export interface CfDataPort extends DataPort {
  readonly auth: CfAuthPort;
  close(): void;
}

export function createCfDataPort(options: CfDataPortOptions): CfDataPort {
  const shared = options.realtime?.auth ?? options.auth;
  const auth =
    shared ?? createCfAuthPort({ baseUrl: options.apiBaseUrl, platform: options.platform, refreshTokenStore: options.refreshTokenStore, fetch: options.fetch });
  const hub = options.realtime ?? createCfRealtimeHub({ baseUrl: options.apiBaseUrl, auth, fetch: options.fetch, WebSocket: options.WebSocket });
  const realtime = hub.scope(options.clubId ?? null);
  let closed = false;

  return {
    auth,
    realtime,
    databaseSleeps: true,
    database: createNeonDatabasePort({
      postgrestUrl: options.postgrestUrl,
      getAccessToken: tokenOptions => auth.getAccessToken(tokenOptions),
      cfApiBaseUrl: options.apiBaseUrl,
      clubId: options.clubId ?? null,
      apikey: options.apikey,
      fetch: options.fetch,
    }),
    close() {
      if (closed) return;
      closed = true;
      realtime.close();
      if (!options.realtime) hub.close();
      if (!shared) auth.close();
    },
  };
}
