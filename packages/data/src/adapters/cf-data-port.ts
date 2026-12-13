import type { DataPort, RealtimePort } from '../port';
import type { ChangeBinding, ChangeListener } from '../realtime';
import { createCfAuthPort, type CfAuthPlatform, type CfAuthPort, type RefreshTokenStore } from './cf-auth';
import { createCfRealtimePort, type CfRealtimePort, type RealtimeSocketFactory } from './cf-realtime';
import { createNeonDatabasePort } from './neon-postgrest';

export interface CfDataPortOptions {
  apiBaseUrl: string;
  postgrestUrl: string;
  platform: CfAuthPlatform;
  refreshTokenStore?: RefreshTokenStore;
  auth?: CfAuthPort;
  clubId?: string | null;
  apikey?: string;
  fetch?: typeof fetch;
  WebSocket?: RealtimeSocketFactory;
}

export interface CfDataPort extends DataPort {
  readonly auth: CfAuthPort;
  close(): void;
}

type Watch = { bindings: readonly ChangeBinding[]; listener: ChangeListener; stop: (() => void) | null };

export function createCfDataPort(options: CfDataPortOptions): CfDataPort {
  const owned = !options.auth;
  const auth =
    options.auth ??
    createCfAuthPort({ baseUrl: options.apiBaseUrl, platform: options.platform, refreshTokenStore: options.refreshTokenStore, fetch: options.fetch });
  const getAccessToken = () => auth.getAccessToken();
  const watches = new Set<Watch>();
  let inner: CfRealtimePort | null = null;
  let userId: string | null = null;
  let known = false;
  let closed = false;

  const attach = (watch: Watch) => {
    watch.stop = inner ? inner.watch(watch.bindings, watch.listener) : null;
  };

  const detachAll = () => {
    for (const watch of watches) {
      watch.stop?.();
      watch.stop = null;
    }
    inner?.close();
    inner = null;
  };

  const rescope = (next: string | null) => {
    if (closed || (known && next === userId)) return;
    known = true;
    detachAll();
    userId = next;
    if (!next) {
      for (const watch of [...watches]) if (watches.has(watch)) watch.listener.onStatus?.('CLOSED');
      return;
    }
    inner = createCfRealtimePort({
      baseUrl: options.apiBaseUrl,
      getAccessToken,
      userId: next,
      clubId: options.clubId ?? null,
      fetch: options.fetch,
      WebSocket: options.WebSocket,
    });
    for (const watch of [...watches]) if (watches.has(watch)) attach(watch);
  };

  const unsubscribe = auth.onChange((_event, session) => rescope(session?.userId ?? null));

  const realtime: RealtimePort = {
    watch(bindings, listener) {
      if (closed) {
        listener.onStatus?.('CHANNEL_ERROR');
        return () => undefined;
      }
      const watch: Watch = { bindings, listener, stop: null };
      watches.add(watch);
      attach(watch);
      return () => {
        if (!watches.delete(watch)) return;
        watch.stop?.();
        watch.stop = null;
      };
    },
  };

  return {
    auth,
    realtime,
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
      unsubscribe();
      detachAll();
      watches.clear();
      if (owned) auth.close();
    },
  };
}
