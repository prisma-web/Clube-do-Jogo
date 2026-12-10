import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTH_MESSAGES,
  authLinkDefaultTarget,
  authLinkFailureReason,
  authLinkProblem,
  authMessage,
  confirmationSentMessage,
  enabledOAuthProviders,
  isEmailLinkType,
  isUnconfirmedEmailError,
  mfaVerifyMessage,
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
