import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTH_MESSAGES,
  authLinkDefaultTarget,
  authLinkFailureReason,
  authLinkProblem,
  authMessage,
  authRedirectTarget,
  cfGoogleStartUrl,
  cloudflareBackend,
  confirmationSentMessage,
  enabledOAuthProviders,
  googleSignInFailureReason,
  isEmailLinkType,
  isUnconfirmedEmailError,
  mfaVerifyMessage,
  safeNext,
  securityArrivalMessage,
  sessionDeviceLabel,
  signupName,
} from './auth';

test('authMessage maps Supabase codes before prose', () => {
  assert.equal(authMessage({ code: 'invalid_credentials', message: 'whatever' }, 'x'), 'E-mail ou senha incorretos.');
  assert.equal(authMessage({ error_code: 'email_exists' }, 'x'), 'Este e-mail já está cadastrado.');
  assert.equal(authMessage({ code: 'captcha_failed' }, 'x'), AUTH_MESSAGES.captcha);
  assert.equal(authMessage({ code: 'over_email_send_rate_limit' }, 'x'), AUTH_MESSAGES.rateLimited);
});

test('authMessage reads the prose when the code is unknown', () => {
  assert.equal(authMessage({ message: 'Invalid login credentials' }, 'x'), AUTH_MESSAGES.invalidCredentials);
  assert.equal(authMessage({ message: 'Password should be at least 12 characters (too short)' }, 'x'), AUTH_MESSAGES.weakPassword);
  assert.equal(authMessage({ message: 'Email not confirmed' }, 'x'), AUTH_MESSAGES.emailNotConfirmed);
  assert.equal(authMessage({ message: 'TypeError: Failed to fetch' }, 'x'), AUTH_MESSAGES.network);
  assert.equal(authMessage(new Error('boom'), 'fallback'), 'fallback');
  assert.equal(authMessage(null, 'fallback'), 'fallback');
});

test('isUnconfirmedEmailError accepts the code or the prose', () => {
  assert.equal(isUnconfirmedEmailError({ code: 'email_not_confirmed' }), true);
  assert.equal(isUnconfirmedEmailError({ message: 'Email not confirmed' }), true);
  assert.equal(isUnconfirmedEmailError({ code: 'invalid_credentials' }), false);
});

test('enabledOAuthProviders keeps the offered order and only enabled ones', () => {
  assert.deepEqual(enabledOAuthProviders({ external: { discord: true, google: true, github: true } }), ['google', 'discord']);
  assert.deepEqual(enabledOAuthProviders({ external: { google: false } }), []);
  assert.deepEqual(enabledOAuthProviders(null), []);
});

test('signup copy', () => {
  assert.equal(signupName('ana@exemplo.com'), 'ana');
  assert.equal(confirmationSentMessage('ana@exemplo.com'), 'Enviamos um link de confirmação para ana@exemplo.com. Abra-o neste ou em outro aparelho para ativar sua conta.');
});

test('mfaVerifyMessage', () => {
  assert.equal(mfaVerifyMessage({ status: 429 }), 'Muitas tentativas. Aguarde um minuto e tente de novo.');
  assert.equal(mfaVerifyMessage({ code: 'mfa_challenge_expired' }), 'Código inválido ou expirado. Confira o aplicativo e tente novamente.');
  assert.equal(mfaVerifyMessage(new Error('x')), 'Não foi possível verificar agora. Tente novamente.');
});

test('email links: types, targets and failure reasons', () => {
  assert.equal(isEmailLinkType('recovery'), true);
  assert.equal(isEmailLinkType('sms'), false);
  assert.equal(isEmailLinkType(null), false);
  assert.equal(authLinkDefaultTarget('recovery'), '/conta/seguranca');
  assert.equal(authLinkDefaultTarget('email_change'), '/conta/seguranca');
  assert.equal(authLinkDefaultTarget('signup'), '/inicio');
  assert.equal(authLinkFailureReason('pkce_code_verifier_not_found'), 'other_device');
  assert.equal(authLinkFailureReason(undefined), 'invalid_link');
  assert.equal(authLinkFailureReason('otp_expired'), 'otp_expired');
});

test('authLinkProblem picks the explanation and the ways out', () => {
  assert.deepEqual(authLinkProblem({ type: 'recovery', reason: 'otp_expired' }).actions.map((a) => a.href), ['/recuperar-senha']);
  assert.equal(authLinkProblem({ reason: 'other_device' }).title, 'Link aberto em outro navegador');
  assert.deepEqual(authLinkProblem({ type: 'email_change' }).actions.map((a) => a.href), ['/entrar']);
  assert.equal(authLinkProblem({ reason: 'otp_expired' }).title, 'Este link não vale mais');
  assert.equal(authLinkProblem({}).title, 'Não foi possível confirmar o acesso');
});

test('securityArrivalMessage', () => {
  assert.equal(securityArrivalMessage({ senha: 'nova' }), 'Link confirmado. Crie sua nova senha abaixo.');
  assert.equal(securityArrivalMessage({ email: 'confirmado' }), 'E-mail alterado.');
  assert.match(securityArrivalMessage({ email: 'pendente' }), /outro endereço/);
  assert.equal(securityArrivalMessage({}), '');
});

test('sessionDeviceLabel names browser and system', () => {
  assert.equal(sessionDeviceLabel(null), 'Dispositivo não informado');
  assert.equal(sessionDeviceLabel('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'), 'Chrome no Android');
  assert.equal(sessionDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari no iOS');
  assert.equal(sessionDeviceLabel('Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/133.0'), 'Firefox no Windows');
  assert.equal(sessionDeviceLabel('okhttp/4.12.0'), 'okhttp/4.12.0');
});

test('safeNext keeps same-site paths', () => {
  assert.equal(safeNext('/convite/abc?x=1'), '/convite/abc?x=1');
  assert.equal(safeNext('/perfil?list=backlog#top'), '/perfil?list=backlog#top');
  assert.equal(safeNext('/a/../conta'), '/conta');
  assert.equal(safeNext('/%5C%5Cevil.test'), '/%5C%5Cevil.test');
});

test('safeNext rejects every form that resolves to another origin', () => {
  for (const value of [
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    'javascript:alert(1)',
    '/\nheader',
    '/\t/evil.test',
    '/.//evil.test',
    '/..//evil.test',
    '/a/..//evil.test',
    '/%2e//evil.test',
    '/%2E%2E//evil.test',
    '/./\\evil.test',
    'evil.test',
    '',
    null,
    undefined,
  ])
    assert.equal(safeNext(value), '/inicio', String(value));
});

test('safeNext output never leaves the site when resolved by a browser', () => {
  for (const value of ['/.//evil.test/x', '/..//evil.test', '/%2e//evil.test']) {
    const resolved = new URL(safeNext(value), 'https://club.example');
    assert.equal(resolved.origin, 'https://club.example');
  }
});

test('authRedirectTarget unwraps Supabase RedirectTo values', () => {
  const site = 'https://club.example';
  assert.equal(authRedirectTarget('https://club.example/auth/callback?next=%2Fconvite%2Fabc', site, '/clubes'), '/convite/abc');
  assert.equal(authRedirectTarget('/conta/seguranca', site, '/clubes'), '/conta/seguranca');
  assert.equal(authRedirectTarget('https://club.example', site, '/conta/seguranca'), '/conta/seguranca');
  for (const value of [
    'https://evil.test/auth/callback?next=/clubes',
    'https://club.example/auth/callback?next=//evil.test',
    'https://club.example/auth/confirm?next=/.//evil.test',
    '//evil.test',
    'not a url',
  ])
    assert.equal(authRedirectTarget(value, site, '/clubes'), '/clubes', value);
});

test('cloudflareBackend turns on only with a Worker URL and a Neon REST endpoint', () => {
  assert.deepEqual(cloudflareBackend('https://api.clube.test/', ' https://neon.test/neondb/rest/v1/ '), {
    apiUrl: 'https://api.clube.test',
    dataApiUrl: 'https://neon.test/neondb/rest/v1',
  });
  assert.deepEqual(cloudflareBackend('http://localhost:8787', 'http://localhost:3001/rest/v1'), { apiUrl: 'http://localhost:8787', dataApiUrl: 'http://localhost:3001/rest/v1' });
  assert.equal(cloudflareBackend('https://api.clube.test', 'https://neon.test'), null);
  assert.equal(cloudflareBackend('https://api.clube.test', 'https://neon.test/rest/v2'), null);
  assert.equal(cloudflareBackend(undefined, 'https://neon.test/rest/v1'), null);
  assert.equal(cloudflareBackend('https://api.clube.test', ''), null);
  assert.equal(cloudflareBackend('  ', '  '), null);
  assert.equal(cloudflareBackend('ftp://api.clube.test', 'https://neon.test/rest/v1'), null);
  assert.equal(cloudflareBackend('api.clube.test', 'https://neon.test/rest/v1'), null);
  assert.equal(cloudflareBackend('https://user:pass@api.clube.test', 'https://neon.test/rest/v1'), null);
  assert.equal(cloudflareBackend('https://api.clube.test?x=1', 'https://neon.test/rest/v1'), null);
  assert.equal(cloudflareBackend('javascript:alert(1)', 'https://neon.test/rest/v1'), null);
});

test('cfGoogleStartUrl builds the web start with a safe next', () => {
  assert.equal(
    cfGoogleStartUrl({ apiUrl: 'https://api.clube.test/', platform: 'web', next: '/c/clube?aba=votos' }),
    'https://api.clube.test/v1/auth/google/start?platform=web&next=%2Fc%2Fclube%3Faba%3Dvotos',
  );
  assert.equal(cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'web' }), 'https://api.clube.test/v1/auth/google/start?platform=web');
  for (const next of ['//evil.test', 'https://evil.test/x', '/\\evil.test'])
    assert.equal(new URL(cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'web', next })).searchParams.get('next'), '/inicio');
});

test('cfGoogleStartUrl carries the app redirect and PKCE challenge', () => {
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const url = new URL(
    cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'mobile', redirectUri: 'clubedojogo://auth/callback', codeChallenge: challenge, next: '/biblioteca' }),
  );
  assert.equal(url.pathname, '/v1/auth/google/start');
  assert.equal(url.searchParams.get('platform'), 'mobile');
  assert.equal(url.searchParams.get('redirect_uri'), 'clubedojogo://auth/callback');
  assert.equal(url.searchParams.get('code_challenge'), challenge);
  assert.equal(url.searchParams.get('next'), '/biblioteca');
  assert.throws(() => cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'mobile', redirectUri: 'clubedojogo://auth/callback', codeChallenge: 'short' }));
  assert.throws(() => cfGoogleStartUrl({ apiUrl: 'https://api.clube.test', platform: 'mobile', redirectUri: '', codeChallenge: challenge }));
});

test('authLinkProblem explains every Google sign-in failure and only offers the login', () => {
  const titles = {
    account_deleted: 'Esta conta foi excluída',
    profile_unavailable: 'Não foi possível abrir sua conta agora',
    identity_conflict: 'Este e-mail já tem outra conta',
    access_denied: 'Login cancelado',
    oauth_denied: 'Login cancelado',
    invalid_state: 'Este login expirou',
    exchange_failed: 'Não foi possível entrar com o Google',
    google_failed: 'Não foi possível entrar com o Google',
    invalid_grant: 'Não foi possível entrar com o Google',
    superseded: 'Não foi possível entrar com o Google',
    missing_verifier: 'Não foi possível entrar com o Google',
  };
  for (const [reason, title] of Object.entries(titles)) {
    const problem = authLinkProblem({ reason, google: true });
    assert.equal(problem.title, title, reason);
    assert.deepEqual(problem.actions, [{ href: '/entrar', label: 'Ir para o login' }], reason);
    assert.doesNotMatch(problem.detail, /senha/i, reason);
  }
  assert.equal(
    authLinkProblem({ reason: 'invalid_state', google: true }).detail,
    'O pedido de login expirou, já foi usado ou foi aberto em outro navegador. Tente entrar de novo.',
  );
  assert.equal(authLinkProblem({ google: true }).title, 'Não foi possível entrar com o Google');
  assert.equal(authLinkProblem({ reason: 'constructor', google: true }).title, 'Não foi possível entrar com o Google');
});

test('Supabase link errors keep their original recovery options without Google mode', () => {
  for (const reason of ['access_denied', 'account_deleted']) {
    const problem = authLinkProblem({ reason });
    assert.equal(problem.title, 'Não foi possível confirmar o acesso');
    assert.deepEqual(problem.actions.map(action => action.href), ['/entrar', '/recuperar-senha']);
  }
  assert.equal(authLinkProblem({ reason: 'invalid_state' }).title, 'Este link não vale mais');
  assert.equal(authLinkProblem({ reason: 'access_denied', type: 'recovery' }).title, 'Este link de recuperação não vale mais');
  assert.equal(authLinkProblem({ reason: 'constructor' }).title, 'Não foi possível confirmar o acesso');
});

test('googleSignInFailureReason folds server and client codes into known reasons', () => {
  assert.equal(googleSignInFailureReason('identity_conflict'), 'identity_conflict');
  assert.equal(googleSignInFailureReason('oauth_denied'), 'access_denied');
  assert.equal(googleSignInFailureReason('invalid_grant'), 'exchange_failed');
  assert.equal(googleSignInFailureReason('http_503'), 'exchange_failed');
  assert.equal(googleSignInFailureReason(null), 'exchange_failed');
  assert.equal(googleSignInFailureReason('toString'), 'exchange_failed');
});
