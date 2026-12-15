import assert from 'node:assert/strict';
import test from 'node:test';
import { AUTH_MESSAGES, GOOGLE_SIGN_IN } from './auth';
import { EMAIL_CODE_SIGN_IN, emailCodeLimitedMessage, emailCodeMessage, emailCodeProblem, emailCodeResendLabel, emailCodeSentMessage, isEmailAddress, normalizeEmailCode } from './email-code';

test('the email carries the code in the subject and the body, says how long it lasts and has no link', () => {
  const { subject, text } = emailCodeMessage('04251783');
  assert.equal(subject, '04251783 é o seu código do Clube do Jogo');
  assert.equal(
    text,
    'Seu código para entrar no Clube do Jogo é 04251783.\n\nEle vale por 10 minutos e só funciona uma vez. Se você não pediu este código, ignore este e-mail.\n',
  );
});

test('the sign-in copy names the two ways in', () => {
  assert.equal(GOOGLE_SIGN_IN.button, 'Continuar com Google');
  assert.equal(EMAIL_CODE_SIGN_IN.open, 'Entrar com código por e-mail');
  assert.match(EMAIL_CODE_SIGN_IN.emailHint, /Google/);
  assert.match(EMAIL_CODE_SIGN_IN.emailSubtitle, /oito dígitos/);
  assert.equal(EMAIL_CODE_SIGN_IN.codeLabel, 'Código de oito dígitos');
});

test('pasted and autofilled codes keep only eight digits', () => {
  assert.equal(normalizeEmailCode('0425 1783'), '04251783');
  assert.equal(normalizeEmailCode('Código: 0425-1783.'), '04251783');
  assert.equal(normalizeEmailCode('042517839'), '04251783');
  assert.equal(normalizeEmailCode('042517a'), '042517');
});

test('the code step never claims that the address has an account', () => {
  assert.equal(
    emailCodeSentMessage('caio@hotmail.com'),
    'Se caio@hotmail.com tiver uma conta, o código chega em instantes e vale por 10 minutos. Confira também o spam.',
  );
});

test('a refused request says that nothing was sent and promises no delivery', () => {
  assert.equal(EMAIL_CODE_SIGN_IN.notSent, 'Nenhum código novo foi enviado. Se você já recebeu um, digite-o abaixo.');
});

test('the resend button counts the cooldown down in seconds, then in minutes', () => {
  assert.equal(emailCodeResendLabel(42), 'Reenviar código em 42 s');
  assert.equal(emailCodeResendLabel(90), 'Reenviar código em 90 s');
  assert.equal(emailCodeResendLabel(91), 'Reenviar código em 2 min');
  assert.equal(emailCodeResendLabel(0), 'Reenviar código');
  assert.equal(emailCodeLimitedMessage(3280), 'Muitos pedidos seguidos. Para pedir outro código, espere 55 min.');
});

test('every failure of the Worker gets its own sentence, and the rest falls back', () => {
  const problem = (code: string) => emailCodeProblem(Object.assign(new Error(code), { status: 400, code }));
  assert.equal(problem('invalid_code'), 'Código incorreto ou vencido. Confira o último e-mail ou peça outro código.');
  assert.equal(problem('invalid_email'), 'Confira o endereço de e-mail.');
  assert.equal(problem('account_deleted'), 'Esta conta do Clube do Jogo foi excluída e não pode mais entrar.');
  assert.equal(problem('profile_unavailable'), 'O código está certo, mas não conseguimos abrir sua conta agora. Peça outro código em alguns minutos.');
  assert.equal(problem('not_configured'), 'O código por e-mail está indisponível agora. Entre com o Google.');
  assert.equal(problem('rate_limited'), AUTH_MESSAGES.rateLimited);
  assert.equal(problem('internal'), 'Não foi possível entrar com o código agora. Tente de novo em alguns minutos.');
  assert.equal(emailCodeProblem(new TypeError('Load failed')), AUTH_MESSAGES.network);
});

test('isEmailAddress accepts an address and refuses anything else', () => {
  for (const valid of ['caio@hotmail.com', 'ana.b+clube@mail.com.br']) assert.equal(isEmailAddress(valid), true, valid);
  for (const invalid of ['', 'caio', 'caio@hotmail', 'a b@hotmail.com', 'a@b@c.com', `${'a'.repeat(250)}@x.co`]) assert.equal(isEmailAddress(invalid), false, invalid);
});
