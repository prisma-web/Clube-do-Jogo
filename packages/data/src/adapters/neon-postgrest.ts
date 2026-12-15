import { createClient } from '@supabase/supabase-js';
import { scopedFetch } from '../club-scope';
import type { DatabasePort } from '../port';
import type { Database } from '../supabase';

export type AccessTokenSource = (options?: { forceRefresh?: boolean; rejectedToken?: string }) => Promise<string | null>;

export interface NeonDatabaseOptions {
  postgrestUrl: string;
  getAccessToken: AccessTokenSource;
  cfApiBaseUrl?: string | null;
  clubId?: string | null;
  apikey?: string;
  fetch?: typeof fetch;
}

export type RealtimeWrite = { path: string; action: string; args: Record<string, unknown> };

type Args = Record<string, unknown>;
type RpcRoute = (args: Args) => RealtimeWrite | null;

const REST_SUFFIX = '/rest/v1';
const CLIENT_KEY = 'neon-data-api';
const MESSAGE_PATHS: Readonly<Record<string, string>> = { cycle: 'cycle-comments', meeting: 'club-messages' };
const REACTION_PATHS: Readonly<Record<string, string>> = { cycle: 'comment-reactions', meeting: 'club-message-reactions' };
const SIMPLE_SELECT = /^[a-z_][a-z0-9_]*(,[a-z_][a-z0-9_]*)*$/;

function without(args: Args, ...keys: readonly string[]): Args {
  return Object.fromEntries(Object.entries(args).filter(([key]) => !keys.includes(key)));
}

function thread(action: string): RpcRoute {
  return args => {
    const path = typeof args.thread_kind === 'string' ? MESSAGE_PATHS[args.thread_kind] : undefined;
    return path ? { path, action, args: without(args, 'thread_kind') } : null;
  };
}

function to(path: string, action: string): RpcRoute {
  return args => ({ path, action, args });
}

export const REALTIME_WRITE_RPCS: Readonly<Record<string, RpcRoute>> = {
  post_thread_message: thread('create'),
  edit_thread_message: thread('edit'),
  delete_thread_message: thread('delete'),
  set_thread_reaction: args => {
    const path = typeof args.thread_kind === 'string' ? REACTION_PATHS[args.thread_kind] : undefined;
    if (!path || typeof args.enabled !== 'boolean') return null;
    return { path, action: args.enabled ? 'add' : 'remove', args: without(args, 'thread_kind', 'enabled') };
  },
  set_scoped_club_game: to('club-cycles', 'set-game'),
  scoped_cycle_undo: to('club-cycles', 'undo'),
  scoped_cycle_redo: to('club-cycles', 'redo'),
  create_club_meeting: to('club-meetings', 'create'),
  approve_club_meeting: to('club-meetings', 'approve'),
  add_meeting_option: to('club-meetings', 'add-option'),
  remove_meeting_option: to('club-meetings', 'remove-option'),
  set_meeting_option_vote: to('club-meetings', 'option-vote'),
  decide_club_meeting: to('club-meetings', 'decide'),
  update_club_meeting: to('club-meetings', 'update'),
  cancel_club_meeting: to('club-meetings', 'cancel'),
  complete_club_meeting: to('club-meetings', 'complete'),
  set_meeting_rsvp: to('club-meetings', 'rsvp'),
  manage_club_member: to('club-memberships', 'manage'),
  accept_club_invite: to('club-memberships', 'join'),
  redeem_club_invite: to('club-memberships', 'redeem'),
  set_club_votes_revealed: to('club-settings', 'reveal'),
  mark_notifications_read: to('notifications', 'read'),
  acknowledge_reward_grant: to('reward-grants', 'acknowledge'),
  set_goty_event_settings: to('goty-events', 'settings'),
  set_goty_category_winner: to('goty-categories', 'winner'),
};

type PatchRoute = (filters: URLSearchParams, body: unknown) => RealtimeWrite | null;

function isRecord(value: unknown): value is Args {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function onlyFilters(filters: URLSearchParams, column: string): string | null {
  const keys: string[] = [];
  filters.forEach((_value, key) => {
    if (key !== 'select') keys.push(key);
  });
  if (keys.length !== 1 || keys[0] !== column || filters.getAll(column).length !== 1) return null;
  return filters.get(column);
}

function inList(value: string | null): string[] | null {
  const match = value ? /^in\.\((.*)\)$/.exec(value) : null;
  if (!match?.[1]) return null;
  return match[1].split(',').map(item => item.replace(/^"(.*)"$/, '$1'));
}

const REALTIME_WRITE_PATCHES: Readonly<Record<string, PatchRoute>> = {
  club_settings: (filters, body) => {
    const clubId = /^eq\.(.+)$/.exec(onlyFilters(filters, 'club_id') ?? '')?.[1];
    return clubId && isRecord(body) ? { path: 'club-settings', action: 'update', args: { club_id: clubId, changes: body } } : null;
  },
  user_notifications: (filters, body) => {
    const ids = inList(onlyFilters(filters, 'id'));
    const clearsRead = isRecord(body) && Object.keys(body).length === 1 && body.read_at === null;
    return ids && clearsRead ? { path: 'notifications', action: 'unread', args: { ids } } : null;
  },
};

function urlOf(input: RequestInfo | URL): URL {
  return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
}

function parseJson(body: BodyInit | null | undefined): unknown {
  if (typeof body !== 'string') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

export function realtimeWriteFor(postgrestUrl: string, input: RequestInfo | URL, init: RequestInit | undefined): RealtimeWrite | null {
  const url = urlOf(input);
  const base = postgrestUrl.replace(/\/+$/, '');
  const target = `${url.origin}${url.pathname}`;
  if (!target.startsWith(`${base}/`)) return null;
  const headers = new Headers(init?.headers);
  const profile = headers.get('content-profile') ?? headers.get('accept-profile');
  if (profile && profile !== 'public') return null;
  const path = target.slice(base.length + 1);
  const method = (init?.method ?? 'GET').toUpperCase();
  const body = parseJson(init?.body);
  if (method === 'POST' && path.startsWith('rpc/')) {
    const route = REALTIME_WRITE_RPCS[path.slice('rpc/'.length)];
    return route ? route(isRecord(body) ? body : {}) : null;
  }
  if (method === 'PATCH') return REALTIME_WRITE_PATCHES[path]?.(url.searchParams, body) ?? null;
  return null;
}

function project(rows: unknown, select: string | null): unknown {
  if (!Array.isArray(rows) || !select || select === '*' || !SIMPLE_SELECT.test(select)) return rows;
  const columns = select.split(',');
  return rows.map(row => (isRecord(row) ? Object.fromEntries(columns.filter(column => column in row).map(column => [column, row[column]])) : row));
}

async function asPostgrest(response: Response, request: { url: URL; headers: Headers; method: string }): Promise<Response> {
  const text = await response.text();
  const init = { status: response.status, statusText: response.statusText, headers: { 'content-type': 'application/json' } };
  if (!response.ok) {
    const body = parseJson(text);
    if (isRecord(body) && typeof body.message === 'string') return new Response(text, init);
    const code = isRecord(body) && typeof body.error === 'string' ? body.error : `http_${response.status}`;
    return new Response(JSON.stringify({ code, message: code, details: null, hint: null }), init);
  }
  if (request.method !== 'PATCH') return new Response(text || null, init);
  if (!request.headers.get('prefer')?.includes('return=representation')) return new Response(null, { status: 204, statusText: response.statusText });
  const rows = project(parseJson(text), request.url.searchParams.get('select'));
  if (request.headers.get('accept')?.includes('application/vnd.pgrst.object+json') && Array.isArray(rows)) {
    if (rows.length === 1) return new Response(JSON.stringify(rows[0]), init);
    return new Response(
      JSON.stringify({
        code: 'PGRST116',
        message: 'JSON object requested, multiple (or no) rows returned',
        details: `The result contains ${rows.length} rows`,
        hint: null,
      }),
      { status: 406, statusText: 'Not Acceptable', headers: init.headers },
    );
  }
  return new Response(JSON.stringify(rows), init);
}

export function createNeonFetch(options: NeonDatabaseOptions): typeof fetch {
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const postgrestUrl = options.postgrestUrl.replace(/\/+$/, '');
  const cfApiBaseUrl = options.cfApiBaseUrl?.replace(/\/+$/, '') || null;

  const withToken = async (send: (token: string | null) => Promise<Response>): Promise<Response> => {
    const token = await options.getAccessToken();
    const response = await send(token);
    if (response.status !== 401) return response;
    const fresh = await options.getAccessToken(token ? { forceRefresh: true, rejectedToken: token } : { forceRefresh: true });
    if (!fresh || fresh === token) return response;
    void response.body?.cancel().catch(() => undefined);
    return send(fresh);
  };

  return async (input, init) => {
    const write = cfApiBaseUrl ? realtimeWriteFor(postgrestUrl, input, init) : null;
    const headers = new Headers(init?.headers);
    headers.delete('x-client-info');
    if (options.apikey) headers.set('apikey', options.apikey);
    else headers.delete('apikey');
    if (write && cfApiBaseUrl) {
      const original = { url: urlOf(input), headers, method: (init?.method ?? 'GET').toUpperCase() };
      const response = await withToken(token =>
        request(`${cfApiBaseUrl}/v1/realtime/writes/${write.path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ action: write.action, args: write.args }),
          signal: init?.signal ?? null,
        }),
      );
      return asPostgrest(response, original);
    }
    return withToken(token => {
      const sent = new Headers(headers);
      if (token) sent.set('authorization', `Bearer ${token}`);
      else sent.delete('authorization');
      return request(input, { ...init, headers: sent });
    });
  };
}

export function createNeonDatabasePort(options: NeonDatabaseOptions): DatabasePort {
  const postgrestUrl = options.postgrestUrl.replace(/\/+$/, '');
  if (!postgrestUrl.endsWith(REST_SUFFIX)) throw new Error(`createNeonDatabasePort: postgrestUrl must end with ${REST_SUFFIX}`);
  const neonFetch = createNeonFetch({ ...options, postgrestUrl });
  return createClient<Database>(postgrestUrl.slice(0, -REST_SUFFIX.length), options.apikey ?? CLIENT_KEY, {
    accessToken: async () => null,
    global: { fetch: scopedFetch(options.clubId ?? null, neonFetch) },
  });
}
