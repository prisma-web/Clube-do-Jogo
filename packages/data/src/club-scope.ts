import { createClient } from '@supabase/supabase-js';
import type { Database, DataSupabaseClient } from './supabase';

export const REALTIME_OPTIONS = {
  timeout: 20_000,
  reconnectAfterMs: (tries: number) => Math.min(60_000, 2_000 * 2 ** Math.max(0, tries - 1)) + Math.round(Math.random() * 3_000),
};

export const clubScopedTables: ReadonlySet<string> = new Set([
  'votes',
  'club_comments',
  'comment_reactions',
  'ranking_snapshots',
  'club_cycle_events',
  'cycle_progress_snapshots',
  'cycle_note_snapshots',
  'club_rewards',
  'club_cycles',
]);

export const CLUB_REQUIRED_MESSAGE = 'Escolha um clube para continuar.';
export const REST_TIMEOUT_MS = 15_000;

const stopError = (message: string) => Object.assign(new Error(message), { code: 'ABORT_ERR' });

function silenceLimit(caller: AbortSignal | null | undefined, ms: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fail: (reason: unknown) => void = () => undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    fail = reject;
  });
  stopped.catch(() => undefined);
  const stop = (reason: unknown) => {
    fail(reason);
    controller.abort(reason);
  };
  const leave = () => stop(caller?.reason ?? stopError('aborted'));
  if (caller?.aborted) leave();
  else caller?.addEventListener('abort', leave, { once: true });
  return {
    signal: controller.signal,
    async next<T>(step: Promise<T>): Promise<T> {
      clearTimeout(timer);
      timer = setTimeout(() => stop(stopError('timeout')), ms);
      try {
        return await Promise.race([stopped, step]);
      } finally {
        clearTimeout(timer);
      }
    },
    release: () => caller?.removeEventListener('abort', leave),
  };
}

type SilenceLimit = ReturnType<typeof silenceLimit>;

async function readText(body: ReadableStream<Uint8Array>, limit: SilenceLimit): Promise<string> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (let part = await limit.next(reader.read()); !part.done; part = await limit.next(reader.read())) {
      chunks.push(part.value);
      size += part.value.byteLength;
    }
  } finally {
    limit.release();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function fetchWithinSilence(request: typeof fetch, url: URL, init: RequestInit | undefined, ms: number): Promise<Response> {
  const limit = silenceLimit(init?.signal, ms);
  try {
    const response = await limit.next(request(url, { ...init, signal: limit.signal }));
    const { body } = response;
    if (body) response.text = () => readText(body, limit);
    else limit.release();
    return response;
  } catch (error) {
    limit.release();
    throw error;
  }
}

export function scopedFetch(
  clubId: string | null,
  baseFetch: typeof fetch = fetch,
  timeoutMs = REST_TIMEOUT_MS,
): typeof fetch {
  return async (input, init) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const table = url.pathname.split('/rest/v1/')[1];
    if (table && clubScopedTables.has(table)) {
      if (!clubId) throw new Error(CLUB_REQUIRED_MESSAGE);
      url.searchParams.set('club_id', `eq.${clubId}`);
      const method = (init?.method || 'GET').toUpperCase();
      if (
        ['POST', 'PATCH'].includes(method) &&
        typeof init?.body === 'string'
      ) {
        const payload = JSON.parse(init.body);
        const scoped = (row: Record<string, unknown>) => ({
          ...row,
          club_id: clubId,
        });
        init = {
          ...init,
          body: JSON.stringify(
            Array.isArray(payload) ? payload.map(scoped) : scoped(payload),
          ),
        };
        const conflict = url.searchParams.get('on_conflict');
        if (
          conflict &&
          !conflict.split(',').includes('club_id') &&
          table === 'votes'
        )
          url.searchParams.set('on_conflict', `club_id,${conflict}`);
      }
    }
    if (!url.pathname.includes('/rest/v1/')) return baseFetch(url, init);
    return fetchWithinSilence(baseFetch, url, init, timeoutMs);
  };
}

export interface ClubScopedClientConfig {
  url: string;
  key: string;
  clubId: string;
  fetch?: typeof fetch;
}

const ACCOUNT_MEMBERS: ReadonlySet<PropertyKey> = new Set(['auth', 'realtime', 'channel', 'getChannels', 'removeChannel', 'removeAllChannels']);

export function createClubScopedClient(account: DataSupabaseClient, config: ClubScopedClientConfig): DataSupabaseClient {
  const scoped = createClient<Database>(config.url, config.key, {
    accessToken: async () => (await account.auth.getSession()).data.session?.access_token || null,
    global: { fetch: scopedFetch(config.clubId, config.fetch) },
  });
  return new Proxy(scoped, {
    get(target, property) {
      const owner = ACCOUNT_MEMBERS.has(property) ? account : target;
      const value = Reflect.get(owner, property);
      return typeof value === 'function' ? value.bind(owner) : value;
    },
  });
}
