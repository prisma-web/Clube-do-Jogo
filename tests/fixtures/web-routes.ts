import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac } from 'node:crypto';
import { globSync } from 'node:fs';
import { mock } from 'node:test';
import { exportJWK, generateKeyPair } from 'jose';
import sharp from 'sharp';
import { issueAccessToken, signingKeys } from '../../apps/cf-api/src/auth/tokens';
import type { Env } from '../../apps/cf-api/src/env';

export type Backend = 'cloudflare' | 'supabase';
type Caller = 'member' | 'visitor' | 'cron' | 'stripe';
type Method = 'GET' | 'HEAD' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RouteCase {
  route: string;
  method?: Method;
  as: Caller;
  query?: string;
  headers?: Record<string, string>;
  params?: Record<string, string>;
  body?: unknown;
  local?: boolean;
  rows?: Record<string, unknown[]>;
  status: number;
  calls?: string[];
  onCloudflare?: string[];
  cloudflareStatus?: number;
}

export interface CatalogRow {
  id: string;
  title: string;
  payload: Record<string, unknown>;
}

export interface LinkRow {
  catalog_id: string;
  game_id: string;
  igdb_id: number | null;
  platform_ids: number[] | null;
}

export const CF_API = 'https://api.clube.test';
export const NEON = 'https://neon.test/neondb/rest/v1';
export const SUPABASE = 'https://project.supabase.co';
export const MEMBER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CLUB = '33333333-3333-4333-8333-333333333333';
export const GAME = '44444444-4444-4444-8444-444444444444';
const ROW = '55555555-5555-4555-8555-555555555555';
const MONTH = '2026-12';
export const INVITE = 'a'.repeat(43);
const SERVICE_TOKEN = 'service-token';
const ANON_KEY = 'anon-key';
const CRON = 'cron-secret';
const PUSH_ENQUEUE = 'push-enqueue-secret';
const STRIPE_SECRET = 'whsec_fixture';
const EXPO_TOKEN = 'ExponentPushToken[abcdefghijklmnop]';
const ROUTES_ROOT = 'apps/web/src/app';

const game = { id: GAME, title: 'Hades', image_url: 'https://img.clube.test/hades.webp', release_year: 2020, igdb_id: 1, genres: [], platforms: [], custom_club_id: null };
const club = { id: CLUB, name: 'Clube', slug: 'clube' };
const CATALOG: CatalogRow[] = [{ id: GAME, title: 'Hades', payload: { ...game, details: {} } }];
const subscription = { id: ROW, user_id: OTHER, endpoint: 'https://fcm.googleapis.com/send/1', p256dh: 'p', auth: 'a' };

const TABLES: Record<string, unknown[]> = {
  club_memberships: [{ club_id: CLUB, user_id: MEMBER, role: 'owner', status: 'active', clubs: club }, { club_id: CLUB, user_id: OTHER, role: 'member', status: 'active', clubs: club }],
  club_settings: [{ member_invites: true }],
  clubs: [club],
  club_invites: [{ club_id: CLUB, invited_by: MEMBER, expires_at: null, revoked_at: null, uses: 0, max_uses: null, clubs: { name: 'Clube' } }],
  profiles: [{ id: MEMBER, name: 'Ana' }],
  votes: [{ created_at: '2026-12-01T00:00:00Z', user_id: MEMBER, game_id: GAME, choice: 'would_play', games: game }],
  backlogs: [{ created_at: '2026-12-01T00:00:00Z', user_id: OTHER, games: game }],
  favorite_games: [],
  club_comments: [{ id: ROW, club_id: CLUB }],
  club_cycles: [{ game_id: GAME }],
  games: [game],
  catalog_game_links: [{ catalog_id: GAME }],
  club_rewards: [{ id: ROW }],
  user_reward_grants: [{ id: ROW, user_id: OTHER }],
  account_preferences: [],
  user_blocks: [],
  push_subscriptions: [subscription],
  push_notification_deliveries: [],
  notification_outbox: [],
  checkout_orders: [],
  billing_manual_reviews: [],
  goty_nominees: [{ id: ROW, game_query: 'Hades', igdb_id: null, game_id: null }],
};

const EXPORTED = [
  'profiles', 'backlogs', 'favorite_games', 'completed_games', 'game_progress', 'user_platforms', 'game_notes', 'game_logs', 'game_statuses',
  'game_lists', 'game_list_items', 'account_preferences', 'club_memberships', 'votes', 'club_comments', 'comment_reactions', 'cycle_note_snapshots',
  'cycle_progress_snapshots', 'user_reward_grants', 'user_blocks', 'club_reports', 'checkout_orders', 'account_deletion_requests',
];

const RPCS: Record<string, unknown> = {
  project_catalog_games: [{ catalog_id: GAME, game }],
  explore_home: { posts: [], trending: [], reviews: [], lists: [], people: [] },
  search_lists: { items: [], has_more: false },
  search_people: { items: [], has_more: false },
  public_profile: { id: OTHER, name: 'Bia', can_view: true },
  follow_counts: { followers: 0, following: 0 },
  preview_club_invite: { club: { name: 'Clube', slug: 'clube' }, member_count: 1, members: [], inviter: null, expires_at: null, membership: null, requires_email: false },
  profile_follows: { people: [], total: 0, hidden: 0 },
  public_game_reviews: { items: [], has_more: false },
  public_game_lists: { items: [], has_more: false },
  trending_signals: [],
  save_trending_games: 0,
  club_vote_privacy: { secret: false, state: 'open' },
  claim_ranking_leader_notification: true,
  claim_vote_threshold_notifications: [{ recipient_user_id: OTHER, notification_sequence: 1 }],
  open_vote_threshold_notification: true,
  enqueue_native_push_deliveries: 1,
  claim_due_meeting_reminders: 0,
  claim_user_push_jobs: [{ job_id: ROW, recipient_user_id: OTHER, club_id: CLUB, event_key: 'k', message: { title: 'Oi', body: '', url: '/inicio', tag: 't' }, attempt: 1 }],
  complete_user_push_job: true,
  claim_native_push_deliveries: [],
  claim_native_push_receipts: [],
  register_native_push_installation: { installation: { linkedAt: '2026-12-01T00:00:00Z' } },
  unlink_native_push_installation: true,
  set_club_picture_url: '2026-12-01T00:00:00Z',
  accept_club_invite: CLUB,
  fulfill_order: null,
};

const uses = (who: 'member' | 'service' | 'visitor', ...calls: string[]) => calls.map((call) => `${who} ${call}`);
const clubLookup = uses('member', 'GET club_memberships');
const recipients = uses('service', 'GET club_memberships', 'GET account_preferences');
const enqueue = uses('service', 'POST rpc/enqueue_native_push_deliveries');
const delivery = [...recipients, ...uses('service', 'GET push_subscriptions'), ...enqueue];
const workerDelivery = [...recipients, 'worker push enqueue'];
const projection = uses('service', 'POST rpc/project_catalog_games');
const picture = { __picture: true };

const PAID = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { payment_status: 'paid', amount_total: 900, currency: 'brl', metadata: { order_id: ROW } } } };
const PARTIAL_REFUND = { id: 'evt_2', type: 'charge.refunded', data: { object: { amount: 900, amount_refunded: 100, refunded: false, currency: 'brl', metadata: { order_id: ROW } } } };
const threshold = { clubId: CLUB, voteMonth: MONTH };

export const ROUTE_CASES: RouteCase[] = [
  { route: '.well-known/apple-app-site-association', as: 'visitor', status: 200 },
  { route: 'emojibase/pt/[file]', as: 'visitor', params: { file: 'data.json' }, status: 200 },
  { route: 'auth/callback', as: 'visitor', query: 'code=abc', status: 307 },
  { route: 'auth/confirm', as: 'visitor', query: 'token_hash=abc&type=signup', status: 307 },
  { route: 'api/account/export', as: 'member', status: 200, calls: uses('service', ...EXPORTED.map((table) => `GET ${table}`)) },
  {
    route: 'api/billing/checkout', method: 'POST', as: 'member', status: 200,
    body: { clubId: CLUB, product: 'premium', months: 1, requestId: ROW },
    calls: [...clubLookup, ...uses('service', 'GET checkout_orders', 'POST checkout_orders', 'PATCH checkout_orders')],
  },
  { route: 'api/billing/products', as: 'visitor', status: 200 },
  { route: 'api/billing/webhook', method: 'POST', as: 'stripe', body: PAID, status: 200, calls: uses('service', 'POST rpc/fulfill_order') },
  {
    route: 'api/billing/webhook', method: 'POST', as: 'stripe', body: PARTIAL_REFUND, status: 200, rows: { checkout_orders: [{ amount_cents: 900 }] },
    calls: uses('service', 'GET checkout_orders', 'POST billing_manual_reviews'),
  },
  { route: 'api/catalog/games/[id]', as: 'visitor', params: { id: GAME }, status: 200, calls: uses('visitor', 'GET games'), onCloudflare: [] },
  { route: 'api/catalog/games/[id]', as: 'member', params: { id: GAME }, status: 200, calls: uses('visitor', 'GET games'), onCloudflare: uses('member', 'GET games') },
  { route: 'api/catalog/requests', as: 'visitor', query: 'q=hades', status: 200 },
  { route: 'api/catalog/requests', method: 'POST', as: 'member', body: { id: GAME }, status: 200 },
  {
    route: 'api/clubs/[id]/invites', method: 'POST', as: 'member', params: { id: CLUB }, body: {}, status: 200,
    calls: uses('member', 'GET club_memberships', 'GET club_settings').concat(uses('service', 'POST club_invites')),
  },
  { route: 'api/clubs/[id]/picture', method: 'POST', as: 'member', params: { id: CLUB }, body: picture, status: 200, calls: uses('member', 'GET club_memberships', 'POST rpc/set_club_picture_url') },
  { route: 'api/discover', as: 'visitor', query: 'source=popular&anonymous=1', status: 200, calls: projection, onCloudflare: [] },
  { route: 'api/discover', as: 'member', query: 'source=popular', status: 200, calls: projection },
  { route: 'api/discover', as: 'visitor', query: 'source=announced&anonymous=1', status: 200, calls: projection, onCloudflare: [] },
  { route: 'api/discover', as: 'member', query: 'source=announced', status: 200, calls: projection },
  {
    route: 'api/discover', as: 'member', query: `source=friends&club_id=${CLUB}`, status: 200,
    calls: uses('member', 'GET club_memberships', 'GET backlogs', 'GET favorite_games', 'GET profiles'),
  },
  { route: 'api/discover', as: 'member', query: `source=ranking&club_id=${CLUB}&month=${MONTH}`, status: 200, calls: uses('member', 'GET club_memberships', 'GET votes') },
  { route: 'api/explore', as: 'visitor', query: 'anonymous=1', status: 200, calls: [...projection, ...uses('visitor', 'POST rpc/explore_home')], onCloudflare: [] },
  { route: 'api/explore', as: 'member', status: 200, calls: [...projection, ...uses('member', 'POST rpc/explore_home')] },
  { route: 'api/explore/lists', as: 'visitor', status: 200, calls: uses('visitor', 'POST rpc/search_lists'), onCloudflare: [] },
  { route: 'api/explore/lists', as: 'member', status: 200, calls: uses('member', 'POST rpc/search_lists') },
  { route: 'api/explore/people', as: 'visitor', status: 200, calls: uses('visitor', 'POST rpc/search_people'), onCloudflare: [] },
  { route: 'api/explore/people', as: 'member', status: 200, calls: uses('member', 'POST rpc/search_people') },
  { route: 'api/explore/trending', method: 'POST', as: 'cron', status: 200, calls: uses('service', 'POST rpc/trending_signals', 'POST rpc/save_trending_games') },
  {
    route: 'api/games/[id]', as: 'member', params: { id: GAME }, local: true, status: 200,
    calls: [...uses('member', 'GET games', 'GET catalog_game_links'), ...projection],
  },
  {
    route: 'api/games/[id]', as: 'visitor', params: { id: GAME }, local: true, status: 200,
    calls: [...uses('visitor', 'GET games'), ...uses('service', 'GET catalog_game_links'), ...projection],
  },
  { route: 'api/games/[id]/media', method: 'POST', as: 'member', params: { id: GAME }, status: 200, calls: uses('member', 'GET catalog_game_links') },
  { route: 'api/games/[id]/mugshots', as: 'member', params: { id: GAME }, status: 200, calls: uses('member', 'GET games') },
  { route: 'api/games/[id]/mugshots', as: 'visitor', params: { id: GAME }, status: 200, calls: uses('visitor', 'GET games'), onCloudflare: [] },
  { route: 'api/games/[id]/reviews', as: 'member', params: { id: GAME }, status: 200, calls: uses('member', 'POST rpc/public_game_reviews') },
  { route: 'api/games/[id]/reviews', as: 'visitor', query: 'anonymous=1', params: { id: GAME }, status: 200, calls: uses('visitor', 'POST rpc/public_game_reviews'), onCloudflare: [] },
  { route: 'api/games/[id]/lists', as: 'member', params: { id: GAME }, status: 200, calls: uses('member', 'POST rpc/public_game_lists') },
  { route: 'api/games/[id]/lists', as: 'visitor', query: 'anonymous=1', params: { id: GAME }, status: 200, calls: uses('visitor', 'POST rpc/public_game_lists'), onCloudflare: [] },
  {
    route: 'api/goty/resolve-covers', method: 'POST', as: 'member', body: {}, status: 200,
    calls: [...uses('member', 'GET goty_nominees'), ...projection, ...uses('service', 'PATCH goty_nominees')],
  },
  { route: 'api/goty/search-games', as: 'member', query: 'q=hades&includeAllYears=true', status: 200, calls: projection },
  { route: 'api/health', as: 'visitor', status: 200 },
  { route: 'api/health', as: 'visitor', query: 'ready=1', status: 200 },
  { route: 'api/invites/[token]', as: 'visitor', params: { token: INVITE }, status: 200, calls: ['service POST rpc/consume_anonymous_request_limit', 'visitor POST rpc/preview_club_invite'], onCloudflare: uses('service', 'POST rpc/preview_club_invite') },
  { route: 'api/invites/[token]', as: 'member', params: { token: INVITE }, status: 200, calls: uses('member', 'POST rpc/preview_club_invite') },
  {
    route: 'api/invites/[token]', method: 'POST', as: 'member', params: { token: INVITE }, status: 200,
    calls: uses('member', 'POST rpc/accept_club_invite', 'GET clubs'),
    onCloudflare: ['worker club-memberships join', ...uses('member', 'GET clubs')],
  },
  { route: 'api/links/[kind]/[segment]', as: 'visitor', params: { kind: 'perfil', segment: OTHER }, status: 200, calls: uses('visitor', 'POST rpc/resolve_link'), onCloudflare: uses('service', 'POST rpc/resolve_link') },
  { route: 'api/links/[kind]/[segment]', as: 'member', params: { kind: 'perfil', segment: OTHER }, status: 200, calls: uses('member', 'POST rpc/resolve_link') },
  ...(['visitor', 'member'] as const).map((as): RouteCase => ({
    route: 'api/lists/[id]', as, params: { id: ROW }, status: 200, rows: { game_lists: [{ id: ROW, owner_id: OTHER, items: [] }] },
    calls: uses(as, 'GET game_lists', 'POST rpc/public_profile'),
    ...(as === 'visitor' && { onCloudflare: uses('service', 'GET game_lists', 'POST rpc/public_profile') }),
  })),
  ...(['visitor', 'member'] as const).flatMap((as): RouteCase[] => {
    const caller = as === 'visitor' ? 'service' : as;
    const answer = (...reads: string[]) => ({ calls: uses(as, 'POST rpc/public_profile', ...reads), onCloudflare: uses(caller, 'POST rpc/public_profile', ...reads) });
    return [
      { route: 'api/profiles/[id]', as, params: { id: OTHER }, status: 200, ...answer('GET favorite_games', 'GET game_logs', 'HEAD game_logs', 'GET game_lists', 'POST rpc/follow_counts') },
      { route: 'api/profiles/[id]/diary', as, params: { id: OTHER }, status: 200, ...answer('GET game_logs') },
      { route: 'api/profiles/[id]/people', as, query: 'direction=followers', params: { id: OTHER }, status: 200, ...answer('POST rpc/profile_follows') },
    ];
  }),
  { route: 'api/local-catalog/[[...path]]', as: 'visitor', params: {}, status: 404 },
  { route: 'api/og/[...path]', as: 'visitor', params: {}, status: 404 },
  { route: 'api/local-catalog/[[...path]]', method: 'POST', as: 'visitor', params: {}, body: {}, status: 404 },
  { route: 'api/media/avatar', method: 'POST', as: 'member', body: picture, status: 200 },
  { route: 'api/media/custom-covers', method: 'POST', as: 'cron', status: 200, calls: uses('service', 'GET games') },
  { route: 'api/media/note', method: 'POST', as: 'member', body: picture, status: 200 },
  { route: 'api/notes/image-urls', method: 'POST', as: 'member', body: { keys: [`notes/${MEMBER}/${'a'.repeat(64)}.webp`] }, status: 200 },
  { route: 'api/platforms/search', as: 'visitor', query: 'q=switch', status: 200 },
  { route: 'api/product-update', as: 'visitor', status: 200 },
  {
    route: 'api/push/club-game', method: 'POST', as: 'member', body: { clubId: CLUB, gameId: GAME, month: MONTH }, status: 200,
    calls: [...clubLookup, ...uses('service', 'GET club_cycles', 'GET games'), ...recipients, ...enqueue],
    onCloudflare: [...clubLookup, ...uses('service', 'GET club_cycles', 'GET games'), ...workerDelivery],
  },
  {
    route: 'api/push/comment', method: 'POST', as: 'member', body: { commentId: ROW }, status: 202,
    calls: [...uses('member', 'GET club_comments'), ...uses('service', 'POST notification_outbox', 'GET clubs', 'GET user_blocks'), ...recipients, ...enqueue],
    onCloudflare: [...uses('member', 'GET club_comments'), ...uses('service', 'POST notification_outbox', 'GET clubs', 'GET user_blocks'), ...workerDelivery],
  },
  {
    route: 'api/push/native-installations', method: 'POST', as: 'member', status: 200,
    body: { installationId: 'installation-1', expoPushToken: EXPO_TOKEN, projectId: 'expo-project', platform: 'ios' },
    calls: uses('member', 'POST rpc/register_native_push_installation'),
  },
  {
    route: 'api/push/native-installations', method: 'DELETE', as: 'member', status: 200,
    body: { installationId: 'installation-1', expoPushToken: EXPO_TOKEN },
    calls: uses('member', 'POST rpc/unlink_native_push_installation'),
  },
  {
    route: 'api/push/ranking-leader', method: 'POST', as: 'member', body: threshold, status: 200,
    calls: [...clubLookup, ...uses('member', 'POST rpc/club_vote_privacy'), ...uses('service', 'GET votes', 'GET games', 'POST rpc/claim_ranking_leader_notification'), ...delivery],
    onCloudflare: [...clubLookup, ...uses('member', 'POST rpc/club_vote_privacy'), ...uses('service', 'GET votes', 'GET games', 'POST rpc/claim_ranking_leader_notification'), ...workerDelivery],
  },
  {
    route: 'api/push/rewards', method: 'POST', as: 'member', body: { clubId: CLUB, clubMonth: MONTH }, status: 200,
    calls: [...clubLookup, ...uses('service', 'GET club_rewards', 'GET user_reward_grants', 'POST push_notification_deliveries'), ...delivery],
    onCloudflare: [...clubLookup, ...uses('service', 'GET club_rewards', 'GET user_reward_grants', 'GET push_notification_deliveries'), ...workerDelivery, ...uses('service', 'POST push_notification_deliveries')],
  },
  {
    route: 'api/push/subscribe', method: 'POST', as: 'member', status: 200,
    body: { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
    calls: [...uses('service', 'GET push_subscriptions', 'DELETE push_subscriptions'), ...uses('member', 'POST push_subscriptions')],
  },
  { route: 'api/push/subscribe', method: 'DELETE', as: 'member', body: { endpoint: subscription.endpoint }, status: 200, calls: uses('member', 'DELETE push_subscriptions') },
  { route: 'api/push/subscribe/status', method: 'POST', as: 'member', body: { endpoint: subscription.endpoint }, status: 200, calls: uses('member', 'GET push_subscriptions') },
  { route: 'api/push/voting-threshold', method: 'POST', as: 'member', body: { ...threshold, action: 'opened' }, status: 200, calls: [...clubLookup, ...uses('member', 'POST rpc/open_vote_threshold_notification')] },
  {
    route: 'api/push/voting-threshold', method: 'POST', as: 'member', body: { ...threshold, action: 'vote-saved', gameId: GAME }, status: 200,
    calls: [...clubLookup, ...uses('service', 'GET votes', 'POST rpc/claim_vote_threshold_notifications'), ...delivery],
    onCloudflare: [...clubLookup, ...uses('service', 'GET votes', 'POST rpc/claim_vote_threshold_notifications'), ...workerDelivery],
  },
  ...(['GET', 'POST'] as const).map((method): RouteCase => ({
    route: 'api/push/worker', method, as: 'cron', status: 200,
    calls: [
      ...uses('service', 'POST rpc/claim_due_meeting_reminders', 'POST rpc/claim_user_push_jobs', 'POST rpc/complete_user_push_job'),
      ...uses('service', 'GET push_subscriptions', 'POST rpc/claim_native_push_deliveries', 'POST rpc/claim_native_push_receipts'),
      ...enqueue,
    ],
    onCloudflare: [],
  })),
  { route: 'api/search', as: 'visitor', query: 'q=hades&anonymous=1', status: 200, calls: projection, onCloudflare: [] },
  { route: 'api/search', as: 'member', query: 'q=hades', status: 200, calls: projection },
  { route: 'api/search/all', as: 'member', query: 'q=hades', status: 200, calls: [...projection, ...uses('member', 'POST rpc/search_lists', 'POST rpc/search_people')] },
  { route: 'api/search/all', as: 'visitor', query: 'q=hades', status: 200, calls: [...projection, ...uses('visitor', 'POST rpc/search_lists', 'POST rpc/search_people')], onCloudflare: [] },
];

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const METHODS: readonly Method[] = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];

const ENVIRONMENT = {
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
  NEXT_PUBLIC_SITE_URL: 'https://clube.test',
  BILLING_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_fixture',
  STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
  PUSH_ENQUEUE_SECRET: PUSH_ENQUEUE,
  PREMIUM_1_MONTHS_CENTS: '900',
  EXPO_PROJECT_ID: 'expo-project',
  VAPID_PUBLIC_KEY: 'public',
  VAPID_PRIVATE_KEY: 'private',
  VAPID_SUBJECT: 'mailto:clube@clube.test',
  MEDIA_S3_ENDPOINT: 'https://r2.clube.test',
  MEDIA_S3_ACCESS_KEY_ID: 'key',
  MEDIA_S3_SECRET_ACCESS_KEY: 'secret',
  MEDIA_PUBLIC_URL: 'https://img.clube.test',
  MEDIA_PUBLIC_BUCKET: 'clube-public',
  MEDIA_PRIVATE_BUCKET: 'clube-private',
};

const BACKENDS: Record<Backend, Record<string, string>> = {
  cloudflare: {
    NEXT_PUBLIC_CF_API_URL: CF_API,
    NEXT_PUBLIC_NEON_DATA_API_URL: NEON,
    POSTGREST_SERVICE_ROLE_KEY: SERVICE_TOKEN,
    SUPABASE_SERVICE_ROLE_KEY: 'supabase-service-key',
    CATALOG_DATABASE_URL: 'postgresql://catalog_web:secret@catalog.neon.test/cgdb',
    CRON_SECRET: CRON,
  },
  supabase: { SUPABASE_SERVICE_ROLE_KEY: SERVICE_TOKEN },
};

const VAULT: Record<string, string> = { catalog_database_url: 'postgresql://catalog_web:secret@db.project.supabase.co/cgdb', cron_secret: CRON };

export async function openWebRoutes(backend: Backend) {
  for (const name of ['NEXT_PUBLIC_CF_API_URL', 'NEXT_PUBLIC_NEON_DATA_API_URL', 'POSTGREST_SERVICE_ROLE_KEY', 'CATALOG_DATABASE_URL', 'CATALOG_SOURCE', 'CRON_SECRET', 'IGDB_CLIENT_ID']) delete process.env[name];
  Object.assign(process.env, ENVIRONMENT, BACKENDS[backend]);

  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const issuer = { JWT_SIGNING_KEY: JSON.stringify({ ...(await exportJWK(privateKey)), kid: 'worker-key', alg: 'ES256' }), JWT_ISSUER: CF_API, JWT_AUDIENCE: 'authenticated' } as Env;
  const { jwks } = await signingKeys(issuer);
  const signIn = () => issueAccessToken(issuer, { userId: MEMBER, email: 'ana@example.com', sessionId: 's-1' }, Math.floor(Date.now() / 1000));
  let memberToken = await signIn();
  const picture = new Uint8Array(await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 10, g: 120, b: 200 } } }).webp().toBuffer());

  const state = {
    keysDown: false,
    data: [] as string[],
    supabase: [] as string[],
    outside: [] as string[],
    catalogUrls: [] as string[],
    vault: [] as string[],
    clients: [] as string[],
    enqueued: [] as unknown[],
    enqueueStatuses: [] as number[],
    rows: {} as Record<string, unknown[]>,
    rpcs: {} as Record<string, (body: Record<string, unknown>) => unknown>,
    tables: {} as Record<string, (filters: URLSearchParams) => unknown[]>,
    databaseDown: false,
    refuseTokenless: false,
    visitorVerdict: null as string | null,
    visitorsCounted: 0,
    catalog: CATALOG,
    links: [] as LinkRow[],
    catalogQueries: 0,
    dataCache: new Map<string, string>(),
  };

  const who = (authorization: string | null) => {
    const token = authorization?.replace('Bearer ', '');
    if (!token || token === ANON_KEY) return 'visitor';
    if (token === memberToken) return 'member';
    return token === SERVICE_TOKEN ? 'service' : `stranger(${token})`;
  };

  function postgrest(target: string, request: Request, body: unknown) {
    if (target === 'rpc/server_secret') {
      const name = (body as { secret_name: string }).secret_name;
      state.vault.push(name);
      return Response.json(VAULT[name]);
    }
    state.data.push(`${who(request.headers.get('authorization'))} ${request.method} ${target}`);
    if (state.refuseTokenless && !request.headers.has('authorization')) return Response.json({ code: 'PGRST302', message: 'missing authentication credentials' }, { status: 401 });
    if (state.databaseDown) return Response.json({ message: 'compute time quota exceeded' }, { status: 503 });
    if (target.startsWith('rpc/')) {
      const name = target.slice('rpc/'.length);
      if (state.rpcs[name])
        try {
          return Response.json(state.rpcs[name]((body ?? {}) as Record<string, unknown>));
        } catch (raised) {
          const { key, message } = raised as { key?: string; message: string };
          return Response.json({ code: 'P0001', message: key, hint: message }, { status: 400 });
        }
      return name in RPCS ? Response.json(RPCS[name]) : Response.json({ code: 'PGRST202', message: `no ${name}` }, { status: 404 });
    }
    if (request.method === 'HEAD') return new Response(null, { headers: { 'content-range': `0-1/${state.tables[target]?.(new URL(request.url).searchParams).length ?? 2}` } });
    const after = new URL(request.url).searchParams.get('id')?.match(/^gt\.(.+)$/)?.[1];
    const rows = (state.rows[target] ?? state.tables[target]?.(new URL(request.url).searchParams) ?? TABLES[target] ?? []).filter((row) => !after || (row as { id: string }).id > after);
    const found = request.method === 'POST' && !rows.length ? [{ id: ROW }] : rows.filter((row, n) => n === 0 || state.tables[target] || !new URL(request.url).searchParams.has('user_id'));
    if (!request.headers.get('accept')?.includes('vnd.pgrst.object')) return Response.json(found);
    return found.length ? Response.json(found[0]) : Response.json({ code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' }, { status: 406 });
  }

  function stripe(request: Request) {
    return request.method === 'POST' ? Response.json({ id: 'cs_1', url: 'https://checkout.stripe.com/c/1' }) : new Response(null, { status: 404 });
  }

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text();
    const json = () => (text ? JSON.parse(text) : null);
    const base = backend === 'cloudflare' ? `${NEON}/` : `${SUPABASE}/rest/v1/`;
    const address = url.origin + url.pathname;
    if (url.origin === SUPABASE) state.supabase.push(`${request.method} ${url.pathname}`);
    if (address.startsWith(base)) return postgrest(address.slice(base.length), request, json());
    if (address.startsWith(`${SUPABASE}/auth/v1/`)) return url.pathname.endsWith('/jwks.json') ? Response.json(jwks) : Response.json({ code: 400, error_code: 'otp_expired' }, { status: 403 });
    if (address === `${CF_API}/.well-known/jwks.json`) return state.keysDown ? new Response('bad gateway', { status: 502 }) : Response.json(jwks);
    if (address.startsWith(`${CF_API}/v1/realtime/writes/`)) {
      const caller = who(request.headers.get('authorization'));
      state.data.push(`worker ${address.slice(`${CF_API}/v1/realtime/writes/`.length)} ${json().action}${caller === 'member' ? '' : ` as ${caller}`}`);
      return Response.json(CLUB);
    }
    if (address === `${CF_API}/v1/push/enqueue`) {
      state.data.push(`worker push enqueue${request.headers.get('authorization') === `Bearer ${PUSH_ENQUEUE}` ? '' : ' without its secret'}`);
      state.enqueued.push(json());
      const status = state.enqueueStatuses.shift() ?? 200;
      return Response.json(status === 200 ? { queued: 1, duplicate: 0 } : { error: 'down' }, { status });
    }
    if (address === `${CF_API}/v1/limits/visitor` && state.visitorVerdict) {
      state.visitorsCounted += 1;
      return Response.json({ verdict: state.visitorVerdict, retryAfterSeconds: 0 });
    }
    state.outside.push(`${request.method} ${url.host}`);
    if (url.host === 'api.stripe.com') return stripe(request);
    if (url.host === 'r2.clube.test') return new Response(null, { status: request.method === 'HEAD' ? 404 : 200 });
    if (address === `${CF_API}/health`) return Response.json({ ok: true });
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  let current = new Headers();
  mock.module('server-only', { exports: {} });
  mock.module('next/headers', { exports: { headers: async () => current, cookies: async () => ({ getAll: () => [], set() {} }) } });
  const background: Promise<unknown>[] = [];
  const nextServer = await import('next/server');
  mock.module('next/server', { exports: { ...nextServer, after: (work: () => Promise<unknown>) => background.push(work()) } });
  const insideCache = new AsyncLocalStorage<boolean>();
  mock.module('next/cache', {
    exports: {
      unstable_cache: (read: () => Promise<unknown>, key: string[]) => async () => {
        const entry = `${key.join()},${read}`;
        const stored = insideCache.getStore() ? undefined : state.dataCache.get(entry);
        if (stored !== undefined) return JSON.parse(stored);
        const value = await insideCache.run(true, read);
        if (!insideCache.getStore()) state.dataCache.set(entry, JSON.stringify(value));
        return value;
      },
    },
  });
  const supabaseJs = await import('@supabase/supabase-js');
  const supabaseSsr = await import('@supabase/ssr');
  const recorded = <Args extends [string, ...unknown[]], Client>(create: (...args: Args) => Client) => (...args: Args) => {
    state.clients.push(new URL(args[0]).origin);
    return create(...args);
  };
  mock.module('@supabase/supabase-js', { exports: { ...supabaseJs, createClient: recorded(supabaseJs.createClient as (url: string, ...rest: unknown[]) => unknown) } });
  mock.module('@supabase/ssr', { exports: { ...supabaseSsr, createServerClient: recorded(supabaseSsr.createServerClient as (url: string, ...rest: unknown[]) => unknown) } });
  mock.module('web-push', { exports: { default: { setVapidDetails() {}, sendNotification: async () => undefined } } });
  class Pool {
    constructor(config: { connectionString: string }) {
      state.catalogUrls.push(config.connectionString);
    }
    on() {
      return this;
    }
    async query(text: string, values: unknown[] = []) {
      state.catalogQueries += 1;
      const answer = <T>(rows: T[]) => ({ rows, rowCount: rows.length });
      if (text.includes('production_game_links')) {
        const ids = values[0] as string[];
        return answer(state.links.filter((link) => ids.includes(link.catalog_id) || ids.includes(link.game_id)));
      }
      const rows = state.catalog.map((row) => ({ ...row, state: 'published', published: true }));
      return answer(/FROM published_games WHERE id=\$1/.test(text) ? rows.filter((row) => row.id === values[0]) : rows);
    }
  }
  class Client {
    host: string;
    user: string;
    constructor({ connectionString }: { connectionString: string }) {
      const url = new URL(connectionString);
      this.host = url.hostname;
      this.user = url.username;
    }
  }
  mock.module('pg', { exports: { default: { Pool, Client } } });

  const files = globSync(['**/route.ts', '.well-known/**/route.ts'], { cwd: ROUTES_ROOT }).map((file) => file.slice(0, -'/route.ts'.length)).sort();
  const handlers = new Map<string, Handler>();
  for (const route of files) {
    const exported = (await import(`../../${ROUTES_ROOT}/${route}/route.ts`)) as Partial<Record<Method, Handler>>;
    for (const method of METHODS) if (exported[method]) handlers.set(`${method} ${route}`, exported[method]);
  }

  function credentials(entry: RouteCase, body: string | undefined): Record<string, string> {
    if (entry.as === 'member') return { authorization: `Bearer ${memberToken}` };
    if (entry.as === 'cron') return { authorization: `Bearer ${CRON}` };
    if (entry.as === 'visitor') return {};
    const at = Math.floor(Date.now() / 1000);
    return { 'stripe-signature': `t=${at},v1=${createHmac('sha256', STRIPE_SECRET).update(`${at}.${body}`).digest('hex')}` };
  }

  async function call(entry: RouteCase) {
    const method = entry.method ?? 'GET';
    const handler = handlers.get(`${method} ${entry.route}`);
    if (!handler) throw new Error(`no handler for ${method} ${entry.route}`);
    const isPicture = typeof entry.body === 'object' && entry.body !== null && '__picture' in entry.body;
    const body = entry.body === undefined || isPicture ? undefined : JSON.stringify(entry.body);
    const request = new Request(`http://localhost/${entry.route}${entry.query ? `?${entry.query}` : ''}`, {
      method,
      headers: { host: 'localhost', ...credentials(entry, body), ...entry.headers },
      body: isPicture ? picture : body,
    });
    Object.assign(state, { data: [], supabase: [], outside: [], clients: [], enqueued: [], rows: entry.rows ?? {} });
    current = request.headers;
    const local = { NODE_ENV: 'development', CATALOG_SOURCE: 'local-file' };
    const saved = { NODE_ENV: process.env.NODE_ENV, CATALOG_SOURCE: process.env.CATALOG_SOURCE };
    if (entry.local) Object.assign(process.env, local);
    try {
      return await handler(request, { params: Promise.resolve(entry.params ?? {}) });
    } finally {
      for (const [name, value] of Object.entries(saved))
        if (value === undefined) Reflect.deleteProperty(process.env, name);
        else Reflect.set(process.env, name, value);
    }
  }

  const renewSession = async () => {
    memberToken = await signIn();
  };

  const visitWith = (headers: HeadersInit) => {
    current = new Headers(headers);
  };

  const finishBackground = () => Promise.all(background.splice(0));

  return { state, call, visitWith, finishBackground, renewSession, handlers: [...handlers.keys()] };
}

export const caseName = ({ method = 'GET', route, as, query }: RouteCase) => `${method} /${route}${query ? `?${query}` : ''} as ${as}`;
export const distinct = (calls: readonly string[]) => [...new Set(calls)].sort();
