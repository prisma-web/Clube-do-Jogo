import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock, test } from 'node:test';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { account, ClientProvider, createQueryClient, useCycleNoteSnapshots, useCyclePeriods, useInvitePreview, useListDetail, type ClientSession } from '@clube-do-jogo/client';
import { createClub, createDataClient, createInvite, redeemInvite, revokeInvite } from '@clube-do-jogo/data';

const { QueryClientProvider: AppQueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query') as typeof import('@tanstack/react-query');

const USER = '11111111-1111-4111-8111-111111111111';
const GAME = '33333333-3333-4333-8333-333333333333';
const CREATED_AT = '2026-12-01T12:00:00.000Z';
const CF = { EXPO_PUBLIC_CF_API_URL: 'https://api.clube.test', EXPO_PUBLIC_NEON_DATA_API_URL: 'https://neon.test/rest/v1' };
const LEGACY = { EXPO_PUBLIC_SUPABASE_URL: 'https://project.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };

type Call = { host: string; method: string; path: string; token: string | null };

const saved = new Map<string, string>();
const keychain = new Map<string, string>();
const storage = {
  getItem: async (key: string) => saved.get(key) ?? null,
  setItem: async (key: string, value: string) => void saved.set(key, value),
  removeItem: async (key: string) => void saved.delete(key),
};
const app: { context: Record<string, unknown> } = { context: {} };

mock.module('react-native', { namedExports: { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } } });
mock.module('expo-crypto', {
  namedExports: {
    CryptoDigestAlgorithm: { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' },
    digest: async () => new ArrayBuffer(0),
    getRandomValues: <T>(array: T) => array,
    randomUUID: () => crypto.randomUUID(),
  },
});
mock.module('@react-native-async-storage/async-storage', { defaultExport: storage });
mock.module('expo-secure-store', {
  namedExports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    getItemAsync: async (key: string) => keychain.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void keychain.set(key, value),
    deleteItemAsync: async (key: string) => void keychain.delete(key),
  },
});
mock.module('../../apps/mobile/src/boot/app-provider.tsx', { namedExports: { useAppInternal: () => app.context } });
const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null };
Object.assign(globalThis, { __DEV__: false, IS_REACT_ACT_ENVIRONMENT: true, window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

const modules = (async () => ({
  platform: await import('../../apps/mobile/src/platform'),
  notes: await import('../../apps/mobile/src/areas/games/notes/notes-sync'),
}))();

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const LEGACY_TOKEN = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: USER, exp: 4_000_000_000 })}.signature`;

const REDEEMED = { club_id: 'club', slug: 'clube', name: 'Clube', joined: true, already_member: false };
const ROWS: Record<string, unknown> = {
  game_notes: [{ id: 'note-1', user_id: USER, game_id: GAME, body: 'Anotação', image_data_url: null, created_at: CREATED_AT, updated_at: CREATED_AT }],
  cycle_note_snapshots: [{ note_id: 'note-0', user_id: USER, game_id: GAME, body: 'Do ciclo', image_data_url: null, created_at: CREATED_AT, updated_at: CREATED_AT }],
  club_cycles: [{ month: '2026-11', status: 'closed', started_at: CREATED_AT, ends_at: null, closed_at: CREATED_AT }],
  game_lists: [],
  'rpc/preview_club_invite': { club: { name: 'Clube', slug: 'clube' }, member_count: 1, members: [], inviter: null, expires_at: null, membership: null, requires_email: false },
  'rpc/redeem_club_invite': REDEEMED,
  '/v1/realtime/writes/club-memberships': REDEEMED,
  'rpc/create_club': { id: 'club', slug: 'clube' },
  'rpc/create_club_invite': { id: 'invite-1', token: 'token-1', path: '/convite/token-1' },
};

function network() {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const path = url.pathname.replace('/rest/v1/', '');
    calls.push({ host: url.host, method: init?.method ?? 'GET', path, token: new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? null });
    if (path === '/v1/auth/refresh') return Response.json({ access_token: 'cloudflare-access', expires_in: 900, refresh_token: 'rotated', user: { id: USER } });
    return Response.json(ROWS[path] ?? null);
  }) as typeof fetch;
  return calls;
}

for (const [mode, env, hosts, token, redeem] of [
  ['Cloudflare', { ...LEGACY, ...CF }, ['api.clube.test', 'neon.test'], 'cloudflare-access', '/v1/realtime/writes/club-memberships'],
  ['Supabase', LEGACY, ['project.supabase.co'], LEGACY_TOKEN, 'rpc/redeem_club_invite'],
] as const) {
  test(`${mode} mode: the app reads and writes notes, invites, lists and clubs in its own backend only`, async (t) => {
    const { platform, notes } = await modules;
    for (const key of [...Object.keys(CF), ...Object.keys(LEGACY)]) delete process.env[key];
    Object.assign(process.env, env);
    platform.resetMobileCfForTests();
    platform.resetMobileSupabaseClientForTests();
    saved.clear();
    keychain.clear();
    saved.set(platform.CF_REFRESH_TOKEN_KEY, 'stored-refresh');
    saved.set('sb-project-auth-token', JSON.stringify({ access_token: LEGACY_TOKEN, refresh_token: 'legacy-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4_000_000_000, user: { id: USER } }));
    const calls = network();
    const club = `club-${mode}`;
    const queryClient = createQueryClient();
    const root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} } as unknown as Element);
    t.after(async () => {
      await act(async () => root.unmount());
      queryClient.clear();
      platform.getMobileCf()?.auth.close();
    });
    const session: ClientSession = {
      ready: true,
      userId: USER,
      isDemo: false,
      sessionEpoch: 1,
      dataClient: createDataClient({ port: platform.getMobileDataPort(club), clubId: club }),
      dataPort: platform.getMobileDataPort,
      newId: () => 'id',
      notify: { show: () => undefined, dismiss: () => undefined },
    };
    app.context = { ready: true, userId: USER, isDemo: false, sessionEpoch: 1, clubId: club, queryClient, isSessionCurrent: () => true };

    let hooks!: { own: ReturnType<typeof notes.useNotes>; remove: ReturnType<typeof notes.useDeleteNote>; snapshots: ReturnType<typeof useCycleNoteSnapshots>; periods: ReturnType<typeof useCyclePeriods>; invite: ReturnType<typeof useInvitePreview>; list: ReturnType<typeof useListDetail> };
    const Probe = () => {
      hooks = {
        own: notes.useNotes(GAME),
        remove: notes.useDeleteNote(),
        snapshots: useCycleNoteSnapshots(GAME, '2026-11'),
        periods: useCyclePeriods(GAME, [{ id: club, name: 'Clube' }]),
        invite: useInvitePreview('token-1', true),
        list: useListDetail('list-1'),
      };
      return null;
    };
    const shared = React.createElement(ClientProvider, { value: session } as React.ComponentProps<typeof ClientProvider>, React.createElement(Probe));
    await act(async () =>
      root.render(React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(AppQueryClientProvider, { client: queryClient }, shared))),
    );
    const loaded = () => ![hooks.own, hooks.snapshots, hooks.invite, hooks.list].some((query) => query.isPending) && hooks.periods.length > 0;
    for (let attempt = 0; attempt < 200 && !loaded(); attempt += 1) await act(() => new Promise((resolve) => setTimeout(resolve, 5)));

    assert.deepEqual([hooks.own.error, hooks.snapshots.error, hooks.invite.error, hooks.list.error], [null, null, null, null]);
    assert.deepEqual([hooks.own.data?.[0]?.body, hooks.snapshots.data?.[0]?.body, hooks.periods[0]?.clubName, hooks.invite.data?.club.slug, hooks.list.data], ['Anotação', 'Do ciclo', 'Clube', 'clube', null]);

    await act(() => hooks.remove.mutateAsync({ gameId: GAME, noteId: 'note-1' }));
    await createClub(account(session), 'Clube', 'clube');
    await createInvite(account(session), club, { expiresIn: null, maxUses: null, withCode: true });
    await revokeInvite(account(session), 'invite-1');
    await redeemInvite(account(session), 'token-1');

    const data = calls.filter((call) => !call.path.startsWith('/v1/auth/'));
    assert.deepEqual([...new Set(data.map((call) => `${call.host} ${call.token}`))].sort(), hosts.map((host) => `${host} ${token}`));
    assert.deepEqual([...new Set(data.map((call) => `${call.method} ${call.path}`))].sort(), [
      'DELETE game_notes',
      'GET club_cycles',
      'GET cycle_note_snapshots',
      'GET game_lists',
      'GET game_notes',
      'POST rpc/create_club',
      'POST rpc/create_club_invite',
      'POST rpc/preview_club_invite',
      `POST ${redeem}`,
      'POST rpc/revoke_club_invite',
    ].sort());
  });
}
