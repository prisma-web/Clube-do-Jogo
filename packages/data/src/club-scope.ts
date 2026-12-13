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

export function scopedFetch(
  clubId: string | null,
  baseFetch: typeof fetch = fetch,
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
    return baseFetch(url, init);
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
