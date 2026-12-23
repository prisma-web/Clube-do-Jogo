import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '@clube-do-jogo/data';
import { getApiBaseUrl } from './config';

function resolveApiUrl(path: string, baseValue: string) {
  let base: URL;
  try {
    base = new URL(baseValue);
  } catch {
    throw new Error('A URL da API está inválida.');
  }
  const localDevelopment = base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !localDevelopment) || base.username || base.password || base.pathname !== '/') {
    throw new Error('A URL da API deve ser uma origem HTTPS.');
  }
  let url: URL;
  try {
    url = new URL(path, `${base.origin}/`);
  } catch {
    throw new Error('A rota da API está inválida.');
  }
  if (url.origin !== base.origin || url.username || url.password || url.hash
    || !(url.pathname === '/api' || url.pathname.startsWith('/api/'))) {
    throw new Error('O aplicativo só acessa rotas /api do servidor configurado.');
  }
  return url.toString();
}

const SESSION_UNCHECKED = 'Não foi possível validar sua sessão.';
const SESSION_EXPIRED = 'Sua sessão expirou. Entre novamente para continuar.';

export interface ApiTokenSource {
  getAccessToken(options?: { forceRefresh?: boolean; rejectedToken?: string }): Promise<string | null>;
}

type SessionClient = Pick<SupabaseClient, 'auth'>;

function supabaseTokens(client: SessionClient): ApiTokenSource {
  return {
    async getAccessToken(options) {
      if (options?.forceRefresh) {
        const refreshed = await client.auth.refreshSession();
        return refreshed.error ? null : refreshed.data.session?.access_token ?? null;
      }
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return data.session?.access_token ?? null;
    },
  };
}

function tokenSource(auth: SessionClient | ApiTokenSource): ApiTokenSource {
  return 'getAccessToken' in auth ? auth : supabaseTokens(auth);
}

export function createMobileApiTransport(auth: SessionClient | ApiTokenSource | null, apiBaseUrlOverride?: string) {
  const tokens = auth ? tokenSource(auth) : null;
  return {
    async request(path: string, init?: RequestInit) {
      const base = apiBaseUrlOverride ?? getApiBaseUrl();
      if (!base) throw new Error('Configure EXPO_PUBLIC_API_BASE_URL para explorar jogos.');
      if (!tokens) throw new Error('Configure o Supabase para acessar a API.');
      const accessToken = (options?: Parameters<ApiTokenSource['getAccessToken']>[0]) =>
        tokens.getAccessToken(options).catch(() => { throw new Error(SESSION_UNCHECKED); });
      const token = await accessToken();
      if (!token) throw new ApiError(401, SESSION_EXPIRED);

      const url = resolveApiUrl(path, base);
      const send = (bearer: string) => {
        const headers = new Headers(init?.headers);
        headers.delete('Authorization');
        headers.delete('Cookie');
        headers.set('Authorization', `Bearer ${bearer}`);
        return fetch(url, { ...init, headers, credentials: 'omit', redirect: 'error' });
      };

      const response = await send(token);
      if (response.status !== 401) return response;

      const fresh = await accessToken({ forceRefresh: true, rejectedToken: token });
      if (!fresh) throw new ApiError(401, SESSION_EXPIRED);

      const retry = await send(fresh);
      if (retry.status === 401) {
        throw new ApiError(401, 'O servidor recusou o acesso mesmo com a sessão renovada.', 'refused-after-refresh');
      }
      return retry;
    },
  };
}
