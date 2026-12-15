import type { CfAuthPort } from './cf-auth';

export interface CfRequestOptions {
  apiUrl: string;
  auth: Pick<CfAuthPort, 'getAccessToken'>;
  fetch?: typeof fetch;
}

export type CfRequest = (path: string, init?: RequestInit) => Promise<Response>;

async function untilAborted<T>(pending: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return pending;
  let abort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([pending, aborted]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export function createCfRequest(options: CfRequestOptions): CfRequest {
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const base = options.apiUrl.replace(/\/+$/, '');
  return async (path, init) => {
    const send = (token: string) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${token}`);
      return request(`${base}${path}`, { ...init, headers });
    };
    const token = await untilAborted(options.auth.getAccessToken(), init?.signal);
    if (!token) return new Response(null, { status: 401 });
    const response = await send(token);
    if (response.status !== 401) return response;
    const fresh = await untilAborted(options.auth.getAccessToken({ forceRefresh: true, rejectedToken: token }), init?.signal);
    if (!fresh || fresh === token) return response;
    void response.body?.cancel().catch(() => undefined);
    return send(fresh);
  };
}
