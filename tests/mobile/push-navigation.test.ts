import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  notificationResponseKey,
  parsePushDestination,
  pushDestinationClubSlug,
  PushNavigationCoordinator,
  PushResponseInbox,
  resolvePushDestination,
} from '../../apps/mobile/src/platform/push-navigation';
import { currentAppPath, resolveNavIntent } from '../../apps/mobile/src/lib/nav-intent';
import type { NativeNotificationResponse } from '../../apps/mobile/src/platform/push-controller';

const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

function response(identifier: string, url: unknown, actionIdentifier = DEFAULT_ACTION): NativeNotificationResponse {
  return { identifier, actionIdentifier, data: { url } };
}

test('accepts only known internal destinations; the old cycle conversation opens the club conversation', () => {
  assert.deepEqual(parsePushDestination('/jogo-do-mes?section=timeline'), { pathname: '/(app)/clube/conversa' });
  assert.deepEqual(parsePushDestination('/jogo-do-mes'), { pathname: '/(app)/(tabs)/clube' });
  assert.deepEqual(parsePushDestination('/ranking'), { pathname: '/(app)/clube/votacao' });
  assert.deepEqual(parsePushDestination('/perfil'), { pathname: '/(app)/perfil' });
  assert.deepEqual(parsePushDestination('/diario'), { pathname: '/(app)/biblioteca/diario' });
  assert.deepEqual(parsePushDestination('/atividade'), { pathname: '/(app)/atividade' });
  assert.deepEqual(parsePushDestination('/novidades/post-1'), { pathname: '/(app)/novidades/[id]', params: { id: 'post-1' } });
  assert.deepEqual(parsePushDestination('/jogos/game-1/anotacoes'), { pathname: '/(app)/anotacoes/[id]', params: { id: 'game-1' } });
  assert.equal(parsePushDestination('/jogos/%2F/anotacoes'), null);
  assert.deepEqual(parsePushDestination('/listas/list-1'), { pathname: '/(app)/listas/[id]', params: { id: 'list-1' } });
  assert.deepEqual(parsePushDestination('/jogos/game%2F42'), {
    pathname: '/(app)/jogos/[id]', params: { id: 'game/42' },
  });
  for (const malicious of [
    'https://evil.test/ranking', '//evil.test/ranking', 'javascript:alert(1)', '/ranking?next=https://evil.test',
    '/jogo-do-mes?section=timeline&next=evil', '/perfil/member/extra', '/ranking#fragment',
    '/jogos/%2e%2e/ranking', '/jogos\\..\\ranking',
  ]) assert.equal(parsePushDestination(malicious), null);
});

test('club notification links (/c/<slug>/...) open the same screens and name their club', () => {
  assert.deepEqual(parsePushDestination('/c/clube-do-jogo/jogo-do-mes?section=timeline'), { pathname: '/(app)/clube/conversa' });
  assert.deepEqual(parsePushDestination('/c/retro-local/ranking'), { pathname: '/(app)/clube/votacao' });
  assert.deepEqual(parsePushDestination('/c/retro-local/conversa'), { pathname: '/(app)/clube/conversa' });
  assert.deepEqual(parsePushDestination('/c/retro-local/ciclos/2026-08'), {
    pathname: '/(app)/clube/ciclos/[month]', params: { month: '2026-08' },
  });
  assert.deepEqual(parsePushDestination('/c/retro-local'), { pathname: '/(app)/(tabs)/clube' });
  assert.deepEqual(parsePushDestination('/c/retro-local/jogos/game-1'), {
    pathname: '/(app)/jogos/[id]', params: { id: 'game-1' },
  });
  assert.equal(pushDestinationClubSlug('/c/retro-local/ranking'), 'retro-local');
  assert.equal(pushDestinationClubSlug('/perfil'), null);
  for (const malformed of [
    '/c/', '/c/ab/ranking', '/c/Retro/ranking', '/c/retro-local?x=1', '/c/retro-local/c/other/ranking',
    '/c/retro-local/ranking?next=https://evil.test', '//c/retro-local/ranking', '/c/retro-local/../ranking',
  ]) {
    assert.equal(parsePushDestination(malformed), null, malformed);
    assert.equal(pushDestinationClubSlug(malformed), null, malformed);
  }
});

test('accepts every old game-of-month section and the remaining in-app destinations', () => {
  for (const section of ['timeline', 'progress', 'notes']) {
    assert.deepEqual(parsePushDestination(`/jogo-do-mes?section=${section}`), {
      pathname: section === 'timeline' ? '/(app)/clube/conversa' : '/(app)/(tabs)/clube',
    });
  }
  assert.deepEqual(parsePushDestination('/configuracoes'), { pathname: '/(app)/configuracoes' });
  assert.deepEqual(parsePushDestination('/seus-jogos'), { pathname: '/(app)/biblioteca/jogos' });
  assert.deepEqual(parsePushDestination('/jogos'), { pathname: '/(app)/(tabs)/jogos' });
  assert.deepEqual(parsePushDestination('/goty-2026'), { pathname: '/(app)/goty-2026' });
  for (const rejected of [
    '/jogo-do-mes?section=other', '/jogo-do-mes?section=notes&next=evil', '/jogo-do-mes?section=',
    '/configuracoes?next=https://evil.test', '/seus-jogos?x=1', '/jogos?q=a', '/goty-2026?x=1',
    '/configuracoes/extra', '/goty-2026/extra', '/seus-jogos#frag',
  ]) assert.equal(parsePushDestination(rejected), null, rejected);
});

test('new destinations are accepted by the inbox and resolve without existence lookups', async () => {
  const never = { game: async () => { throw new Error('unexpected'); }, profile: async () => { throw new Error('unexpected'); } };
  for (const url of ['/jogo-do-mes?section=notes', '/configuracoes', '/seus-jogos', '/jogos', '/goty-2026']) {
    assert.equal(new PushResponseInbox().capture(response(`n-${url}`, url)), true, url);
    assert.ok(await resolvePushDestination(url, never));
  }
});

test('old and site links open the screens that replaced them', () => {
  for (const [link, pathname, path] of [
    ['clubedojogo://diario', '/(app)/biblioteca/diario', '/biblioteca/diario'],
    ['/seus-jogos', '/(app)/biblioteca/jogos', '/biblioteca/jogos'],
    ['/jogo-do-mes', '/(app)/(tabs)/clube', '/clube'],
    ['/ranking', '/(app)/clube/votacao', '/clube/votacao'],
    ['/conta', '/(app)/configuracoes', '/configuracoes'],
    ['/atividade', '/(app)/atividade', '/atividade'],
  ]) {
    assert.deepEqual(resolveNavIntent(link), { pathname }, link);
    assert.equal(currentAppPath(link), path, link);
  }
  for (const untouched of ['/', '/jogos/abc', 'clubedojogo://auth/callback?code=1', 'https://evil.test/diario']) {
    assert.equal(currentAppPath(untouched), untouched);
  }
});

test('removed game/profile destinations fall back to a recoverable home route', async () => {
  const missing = { game: async () => false, profile: async () => false };
  assert.deepEqual(await resolvePushDestination('/jogos/old-game', missing), {
    pathname: '/(app)/(tabs)/inicio',
  });
  assert.deepEqual(await resolvePushDestination('/perfil/old-profile', missing), {
    pathname: '/(app)/(tabs)/inicio',
  });
  const present = { game: async (id: string) => id === 'game-1', profile: async () => true };
  assert.deepEqual(await resolvePushDestination('/jogos/game-1', present), {
    pathname: '/(app)/jogos/[id]', params: { id: 'game-1' },
  });
});

test('foreground/background and cold-start copies dedupe by notification and action', () => {
  const inbox = new PushResponseInbox();
  const cold = response('notification-1', '/ranking');
  assert.equal(inbox.capture(cold), true);
  assert.equal(inbox.capture({ ...cold }), false);
  assert.equal(notificationResponseKey(cold), `notification-1\u0000${DEFAULT_ACTION}`);
  assert.deepEqual(inbox.consume()?.data, { url: '/ranking' });
  assert.equal(inbox.consume(), null);
  assert.equal(inbox.capture(response('notification-1', '/ranking', 'custom-action')), false);
});

test('malicious URLs never become pending navigation intents', () => {
  const inbox = new PushResponseInbox();
  assert.equal(inbox.capture(response('bad-1', 'https://evil.test')), false);
  assert.equal(inbox.capture(response('bad-2', '/ranking', 'custom-action')), false);
  assert.equal(inbox.peek(), null);
});

test('logout clears an authenticated account pending intent without clearing process dedupe', () => {
  const inbox = new PushResponseInbox();
  const tap = response('notification-a', '/perfil');
  assert.equal(inbox.capture(tap), true);
  inbox.clearPending();
  assert.equal(inbox.peek(), null);
  assert.equal(inbox.capture(tap), false);
});

test('initial logged-out auth state preserves a cold-start tap through the following login', () => {
  const navigation = new PushNavigationCoordinator();
  assert.equal(navigation.capture(response('cold-login', '/ranking')), true);
  assert.equal(navigation.updateBoundary({ ready: true, userId: null, epoch: 0, isDemo: false }), false);
  assert.equal(navigation.peek()?.identifier, 'cold-login');
  assert.equal(navigation.updateBoundary({ ready: false, userId: 'account-a', epoch: 1, isDemo: false }), false);
  assert.equal(navigation.peek()?.identifier, 'cold-login');
  assert.equal(navigation.updateBoundary({ ready: true, userId: 'account-a', epoch: 1, isDemo: false }), true);
  const resolution = navigation.beginResolution();
  assert.ok(resolution);
  assert.equal(navigation.consume(resolution, { ready: true, userId: 'account-a', epoch: 1, isDemo: false })?.identifier, 'cold-login');
});

test('every auth boundary invalidates an old resolver before ready-state returns', () => {
  const navigation = new PushNavigationCoordinator();
  navigation.updateBoundary({ ready: true, userId: 'account-a', epoch: 1, isDemo: false });
  navigation.capture(response('dynamic-a', '/jogos/game-a'));
  const accountAResolution = navigation.beginResolution();
  assert.ok(accountAResolution);

  assert.equal(navigation.updateBoundary({ ready: false, userId: 'account-a', epoch: 2, isDemo: false }), false);
  assert.equal(navigation.isCurrent(accountAResolution), false);
  assert.equal(navigation.peek()?.identifier, 'dynamic-a');

  assert.equal(navigation.updateBoundary({ ready: true, userId: 'account-a', epoch: 2, isDemo: false }), true);
  const refreshedResolution = navigation.beginResolution();
  assert.ok(refreshedResolution);
  assert.notEqual(refreshedResolution.generation, accountAResolution.generation);
});

test('account switch, logout and demo clear the previous account intent', () => {
  for (const boundary of [
    { ready: false, userId: 'account-b', epoch: 2, isDemo: false },
    { ready: true, userId: null, epoch: 2, isDemo: false },
    { ready: true, userId: 'demo-user', epoch: 2, isDemo: true },
  ]) {
    const navigation = new PushNavigationCoordinator();
    navigation.updateBoundary({ ready: true, userId: 'account-a', epoch: 1, isDemo: false });
    navigation.capture(response(`pending-${String(boundary.userId)}`, '/perfil'));
    assert.equal(navigation.updateBoundary(boundary), false);
    assert.equal(navigation.peek(), null);
  }
});

test('a new account tap captured during hydration survives after the old intent is cleared', () => {
  const navigation = new PushNavigationCoordinator();
  navigation.updateBoundary({ ready: true, userId: 'account-a', epoch: 1, isDemo: false });
  navigation.capture(response('old-account', '/perfil'));
  navigation.updateBoundary({ ready: false, userId: 'account-b', epoch: 2, isDemo: false });
  assert.equal(navigation.peek(), null);
  navigation.capture(response('new-account', '/ranking'));
  assert.equal(navigation.updateBoundary({ ready: true, userId: 'account-b', epoch: 2, isDemo: false }), true);
  assert.equal(navigation.peek()?.identifier, 'new-account');
});

test('rendered auth transition blocks a stale commit before its boundary effect runs', async () => {
  const navigation = new PushNavigationCoordinator();
  const accountA = { ready: true, userId: 'account-a', epoch: 1, isDemo: false } as const;
  navigation.updateBoundary(accountA);
  navigation.capture(response('render-race', '/jogos/game-a'));
  const resolution = navigation.beginResolution();
  assert.ok(resolution);
  let finishLookup!: (exists: boolean) => void;
  const gameExists = new Promise<boolean>(resolve => { finishLookup = resolve; });
  const lookup = resolvePushDestination(resolution.response.data.url, {
    game: () => gameExists,
    profile: async () => false,
  });
  const accountBHydrating = { ready: false, userId: 'account-b', epoch: 2, isDemo: false } as const;
  finishLookup(true);
  await lookup;
  assert.equal(navigation.consume(resolution, accountBHydrating), null);
  assert.equal(navigation.peek()?.identifier, 'render-race');
});
