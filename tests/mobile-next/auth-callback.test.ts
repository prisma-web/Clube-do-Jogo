import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callbackStep, signedOutTarget } from '../../apps/mobile-next/src/areas/auth/callback';
import { authCallbackPath, beginAuthSession, captureAuthRedirect, endAuthSession } from '../../apps/mobile-next/src/areas/auth/auth-session';
import { firstParam } from '../../apps/mobile-next/src/areas/auth/params';

const site = 'https://club.example';

test('a PKCE code is exchanged and returns to the requested page', () => {
  assert.deepEqual(callbackStep({ code: 'abc', next: '/convite/x' }, site), { kind: 'exchange', code: 'abc', target: '/convite/x', type: null });
  assert.deepEqual(callbackStep({ code: 'abc', type: 'recovery' }, site), { kind: 'exchange', code: 'abc', target: '/conta/seguranca', type: 'recovery' });
});

test('repeated params use their first value instead of failing', () => {
  assert.deepEqual(callbackStep({ code: ['one', 'two'], next: ['/a', '/b'] }, site), { kind: 'exchange', code: 'one', target: '/a', type: null });
  assert.deepEqual(callbackStep({ error_code: ['otp_expired', 'x'], type: ['email_change'] }, site), { kind: 'fail', reason: 'otp_expired', type: 'email_change' });
  assert.equal(firstParam(['x', 'y']), 'x');
  assert.equal(firstParam([]), undefined);
  assert.equal(firstParam(null), undefined);
});

test('a token_hash link never signs the app in', () => {
  const link = { token_hash: 'pkce_attacker', type: 'magiclink', next: '/inicio' };
  assert.deepEqual(callbackStep(link, site), { kind: 'fail', reason: 'invalid_link', type: 'magiclink' });
});

test('errors from Supabase become the link problem', () => {
  assert.deepEqual(callbackStep({ error: 'access_denied' }, site), { kind: 'fail', reason: 'access_denied', type: null });
  assert.deepEqual(callbackStep({}, site), { kind: 'fail', reason: 'invalid_link', type: null });
});

test('a message link opens the target, through sign-in when signed out', () => {
  const step = callbackStep({ message: 'Confirme no outro e-mail', next: '/conta/seguranca' }, site);
  assert.deepEqual(step, { kind: 'open', target: '/conta/seguranca?email=pendente' });
  assert.equal(signedOutTarget('/conta/seguranca?email=pendente'), '/entrar?next=%2Fconta%2Fseguranca%3Femail%3Dpendente');
});

test('next never leaves the site', () => {
  assert.deepEqual(callbackStep({ code: 'abc', next: 'https://evil.test/x' }, site), { kind: 'exchange', code: 'abc', target: '/inicio', type: null });
  assert.deepEqual(callbackStep({ code: 'abc', next: '//evil.test' }, null), { kind: 'exchange', code: 'abc', target: '/inicio', type: null });
});

test('a provider redirect opens the callback route with its params', () => {
  assert.equal(authCallbackPath('clubedojogo-next://auth/callback?code=abc&next=%2Fconvite%2Fx'), '/auth/callback?code=abc&next=%2Fconvite%2Fx');
  assert.equal(authCallbackPath('clubedojogo://auth/callback?error=access_denied'), '/auth/callback?error=access_denied');
  assert.equal(authCallbackPath('clubedojogo-next://jogos/1'), null);
  assert.equal(authCallbackPath('https://evil.test/auth/callback?code=abc'), null);
});

test('outside a login session the deep link goes to the router', () => {
  assert.equal(captureAuthRedirect('clubedojogo-next://auth/callback?code=abc'), false);
});

test('during a login session the callback has one consumer, whichever arrives first', () => {
  const url = 'clubedojogo-next://auth/callback?code=abc&next=%2Finicio';
  beginAuthSession();
  assert.equal(captureAuthRedirect('clubedojogo-next://jogos/1'), false);
  assert.equal(captureAuthRedirect(url), true);
  assert.equal(endAuthSession({ type: 'success', url }), '/auth/callback?code=abc&next=%2Finicio');
  assert.equal(captureAuthRedirect(url), false);

  beginAuthSession();
  assert.equal(captureAuthRedirect(url), true);
  assert.equal(endAuthSession({ type: 'dismiss' }), '/auth/callback?code=abc&next=%2Finicio');

  beginAuthSession();
  assert.equal(endAuthSession({ type: 'success', url }), '/auth/callback?code=abc&next=%2Finicio');

  beginAuthSession();
  assert.equal(endAuthSession({ type: 'cancel' }), null);
});
