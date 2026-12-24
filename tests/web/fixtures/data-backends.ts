import type { BrowserContext, Page, Route } from '@playwright/test';

export const CLOUDFLARE = { api: 'http://127.0.0.1:4801', neon: 'http://127.0.0.1:4802' };
export const SUPABASE = { url: 'http://127.0.0.1:4803' };
export const VAPID_PUBLIC_KEY = Buffer.from([4, ...Array.from({ length: 64 }, (_, n) => n + 1)]).toString('base64url');

export const MEMBER = '11111111-1111-4111-8111-111111111111';
const STALE_MEMBER = '99999999-9999-4999-8999-999999999999';
const OTHER = '22222222-2222-4222-8222-222222222222';
export const CLUB = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const GAME = '33333333-3333-4333-8333-333333333333';
export const MEETING_ID = '44444444-4444-4444-8444-444444444444';
const CREATED_AT = '2026-12-01T12:00:00.000Z';

export type Backend = 'cloudflare' | 'supabase';
export type Call = { origin: 'api' | 'neon' | 'supabase'; method: string; path: string; query: string; body: unknown };

type ApiReply = { status: number; json: unknown; headers?: Record<string, string> };

const SESSION = { access_token: 'cloudflare-access', token_type: 'bearer', expires_in: 900, user: { id: MEMBER, email: 'ana@example.com' } };

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function legacySession(userId: string) {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'ana@example.com', app_metadata: {}, user_metadata: {}, created_at: CREATED_AT };
  const access_token = [base64url({ alg: 'HS256', typ: 'JWT' }), base64url({ sub: userId, exp: expires_at, aal: 'aal1', role: 'authenticated' }), 'signature'].join('.');
  return { access_token, refresh_token: 'legacy-refresh', token_type: 'bearer', expires_in: 3600, expires_at, user };
}

const CLUB_ROW = { id: CLUB, name: 'Clube da Ana', slug: 'clube-da-ana', archived_at: null, club_settings: { timezone: 'America/Sao_Paulo', art: null, picture_updated_at: CREATED_AT } };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const TABLES: Record<string, unknown[]> = {
  club_memberships: [{ role: 'owner', status: 'active', user_id: MEMBER, joined_at: CREATED_AT, clubs: CLUB_ROW }],
  profiles: [{ id: MEMBER, name: 'Ana', avatar_url: null, avatar_crop: null, bio: null, created_at: CREATED_AT }],
  games: [{ id: GAME, title: 'Hades', image_url: null, release_year: 2020, genres: [], platforms: [] }],
  user_blocks: [{ user_id: MEMBER, blocked_user_id: OTHER }],
  club_pictures: [{ club_id: CLUB, image_url: null, image_data_url: PIXEL, crop: null }],
  club_settings: [{ club_id: CLUB, vote_limit: 3, vote_limit_custom: false, cycle_days: 30, timezone: 'America/Sao_Paulo', member_invites: false, secret_voting: false }],
};

const INVITE = { id: 'invite-1', token: 'token-1', path: '/convite/token-1', code: 'K7QXM2PA', code_display: 'K7QX-M2PA', expires_at: null, max_uses: null, uses: 0, created_at: CREATED_AT };
const MEETING = { id: MEETING_ID, club_id: CLUB, label: 'Encontro de dezembro', title: 'Encontro de dezembro', status: 'proposed', mode: 'in_person', created_by: OTHER, created_at: CREATED_AT, updated_at: CREATED_AT };
const MEMBER_ROW = { status: 'active', avatar_url: null, avatar_crop: null };
export const REWARD_GRANT = {
  id: 'grant-1',
  reward_id: 'reward-1',
  granted_at: CREATED_AT,
  seen_at: null,
  reward: { id: 'reward-1', club_month: '2026-11', code: '2026-11-theme', kind: 'theme', name: 'Tema Bosque Luminoso', description: null, theme_id: 'luminous-grove', image_url: null },
};

const RPCS: Record<string, unknown> = {
  preview_club_invite: { club: { name: 'Clube do Bruno', slug: 'clube-do-bruno' }, member_count: 3, members: [], inviter: null, expires_at: null, membership: null, requires_email: false },
  redeem_club_invite: { club_id: CLUB, slug: CLUB_ROW.slug, name: CLUB_ROW.name, joined: true, already_member: false },
  create_club: { id: CLUB, slug: CLUB_ROW.slug },
  create_club_invite: INVITE,
  create_club_meeting: MEETING,
  list_club_invites: [],
  club_meetings_overview: [],
  my_club_cards: [],
  club_meeting_detail: { meeting: MEETING, my_role: 'owner', options: [], rsvps: [], my_rsvp: null, counts: { going: 0, maybe: 0, not_going: 0, pending: 2, members: 2 }, members: [] },
  club_member_list: [
    { ...MEMBER_ROW, user_id: MEMBER, role: 'owner', name: 'Ana' },
    { ...MEMBER_ROW, user_id: OTHER, role: 'member', name: 'Bruno' },
  ],
  set_club_picture: CREATED_AT,
  set_club_picture_crop: CREATED_AT,
  create_custom_game: { id: 'custom-1', title: 'Hades', image_url: null, release_year: null, genres: [], platforms: [], custom_club_id: CLUB },
};

function rest(tables: Record<string, unknown[]>, method: string, name: string, body: unknown, wantsObject: boolean): { status: number; json?: unknown } {
  if (name.startsWith('rpc/')) return { status: 200, json: RPCS[name.slice('rpc/'.length)] ?? null };
  if (method === 'GET') {
    const rows = tables[name] ?? [];
    if (!wantsObject) return { status: 200, json: rows };
    return rows.length ? { status: 200, json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'no rows', details: null, hint: null } };
  }
  const row = (Array.isArray(body) ? body : [body ?? {}]) as unknown[];
  return { status: method === 'POST' ? 201 : 200, json: wantsObject ? row[0] : row };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

export async function fakeBackends(page: Page, context: BrowserContext, backend: Backend, baseURL: string) {
  const calls: Call[] = [];
  const tables = { ...TABLES };
  const down = new Set<string>();
  const signIn: { refresh: 'answer' | 'hang' | 'down'; logout: 'answer' | 'hang'; expiresIn: number; signedOut: boolean; methods: string[]; start: ApiReply; verify: ApiReply } = {
    refresh: 'answer',
    logout: 'answer',
    expiresIn: SESSION.expires_in,
    signedOut: false,
    methods: ['google', 'email_code'],
    start: { status: 202, json: { ok: true } },
    verify: { status: 200, json: SESSION },
  };
  const legacy = legacySession(backend === 'cloudflare' ? STALE_MEMBER : MEMBER);
  const reply = (route: Route, status: number, json: unknown, headers: Record<string, string> = {}) => {
    const origin = route.request().headers().origin ?? '*';
    return route.fulfill({
      status,
      headers: { ...CORS, 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '*', 'access-control-expose-headers': 'retry-after', ...headers },
      json: json ?? null,
    });
  };
  const record = (route: Route, origin: Call['origin']) => {
    const request = route.request();
    const url = new URL(request.url());
    const call: Call = {
      origin,
      method: request.method(),
      path: url.pathname.replace(/^\/rest\/v1\//, ''),
      query: url.search,
      body: request.postDataJSON() as unknown,
    };
    if (call.method !== 'OPTIONS') calls.push(call);
    return call;
  };
  const database = (origin: 'neon' | 'supabase') => (route: Route) => {
    const { method, path, body } = record(route, origin);
    if (method === 'OPTIONS') return reply(route, 200, null);
    if (path.startsWith('/auth/v1/user')) return reply(route, 200, legacy.user);
    if (path.startsWith('/auth/')) return reply(route, 200, {});
    if (down.has(path)) return reply(route, 500, { code: 'XX000', message: 'fora do ar', details: null, hint: null });
    const result = rest(tables, method, path, body, (route.request().headers().accept ?? '').includes('pgrst.object'));
    return reply(route, result.status, result.json);
  };

  await page.route(`${CLOUDFLARE.neon}/**`, database('neon'));
  await page.route(`${SUPABASE.url}/**`, database('supabase'));
  await page.route(`${CLOUDFLARE.api}/**`, (route) => {
    const { path, method, body } = record(route, 'api');
    if (method === 'OPTIONS') return reply(route, 200, null);
    if (path === '/v1/auth/refresh' && signIn.refresh === 'hang') return new Promise<void>(() => {});
    if (path === '/v1/auth/refresh' && signIn.refresh === 'down') return reply(route, 503, { error: 'unavailable' });
    if (path === '/v1/auth/refresh') return signIn.signedOut ? reply(route, 401, { error: 'invalid_grant' }) : reply(route, 200, { ...SESSION, expires_in: signIn.expiresIn });
    if (path === '/v1/auth/logout' && signIn.logout === 'hang') return new Promise<void>(() => {});
    if (path === '/v1/auth/methods') return reply(route, 200, { methods: signIn.methods });
    if (path === '/v1/auth/email/start') return reply(route, signIn.start.status, signIn.start.json, signIn.start.headers);
    if (path === '/v1/auth/email/verify') {
      if (signIn.verify.status === 200) signIn.signedOut = false;
      return reply(route, signIn.verify.status, signIn.verify.json);
    }
    if (path === '/v1/push/subscribe/status') return reply(route, 200, { subscribed: true, count: 1, owned: true });
    if (path === '/v1/push/subscribe') return reply(route, 200, { ok: true });
    if (path === '/v1/auth/me') return reply(route, 200, { user_id: MEMBER });
    const write = `${path.split('/').at(-1)}:${(body as { action?: string } | null)?.action}`;
    return reply(route, 200, path === '/v1/realtime/writes/club-meetings' ? MEETING : write === 'club-memberships:redeem' ? RPCS.redeem_club_invite : null);
  });
  await page.route(`${baseURL}/api/**`, (route) => route.fulfill({ status: 503, json: { error: 'fora do ar' } }));
  await page.routeWebSocket(/.*/, (socket) => {
    const url = socket.url();
    if (url.startsWith(baseURL.replace(/^http/, 'ws'))) socket.connectToServer();
    else if (url.startsWith(SUPABASE.url.replace(/^http/, 'ws'))) calls.push({ origin: 'supabase', method: 'WS', path: '/realtime', query: '', body: null });
  });
  await context.addCookies([{ name: 'sb-127-auth-token', value: `base64-${base64url(legacy)}`, url: baseURL }]);
  const stale = ({ query, body }: Call) => `${query} ${typeof body === 'string' ? body : JSON.stringify(body ?? null)}`.includes(STALE_MEMBER);
  const stray = (call: Call) => (call.origin === 'supabase') === (backend === 'cloudflare') || stale(call);
  return {
    tables,
    down,
    signIn,
    sent: (method: string, path: string) => calls.filter((call) => !stray(call) && call.method === method && call.path === path),
    strays: () => [...new Set(calls.filter(stray).map((call) => `${call.origin} ${call.method} ${call.path}${stale(call) ? ' as the stale member' : ''}`))].sort(),
  };
}
