import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expiryOptionLabel,
  formatInviteCode,
  INVITE_CODE_ALPHABET,
  inviteBlockText,
  inviteCodeFieldValue,
  inviteExpiryText,
  inviteJoinedMessage,
  inviteShareMessage,
  inviteStatus,
  inviteTitle,
  inviteUsesText,
  isInviteToken,
  maskInviteCodeInput,
  normalizeInviteCode,
  parseInviteInput,
} from './invites';

test('normalizes typed invite codes the way the database does', () => {
  assert.equal(normalizeInviteCode('k7qx-m2pa'), 'K7QXM2PA');
  assert.equal(normalizeInviteCode('  K7QX M2PA '), 'K7QXM2PA');
  assert.equal(normalizeInviteCode('OIL0-1111'), '01101111', 'O reads as 0, I and L as 1');
  assert.equal(normalizeInviteCode('K7QX-M2P'), null, 'too short');
  assert.equal(normalizeInviteCode('K7QX-M2PAA'), null, 'too long');
  assert.equal(normalizeInviteCode('K7QX-M2PU'), null, 'U is not in the alphabet');
  assert.equal(normalizeInviteCode(''), null);
  assert.equal(INVITE_CODE_ALPHABET.length, 32);
  for (const letter of 'ILOU') assert.equal(INVITE_CODE_ALPHABET.includes(letter), false);
});

test('formats and masks codes as XXXX-XXXX', () => {
  assert.equal(formatInviteCode('k7qxm2pa'), 'K7QX-M2PA');
  assert.equal(formatInviteCode('K7QX-M2PA'), 'K7QX-M2PA');
  assert.equal(formatInviteCode('nope'), 'nope');
  assert.equal(maskInviteCodeInput('k7q'), 'K7Q');
  assert.equal(maskInviteCodeInput('k7qxm'), 'K7QX-M');
  assert.equal(maskInviteCodeInput('k7qx-m2pa-extra'), 'K7QX-M2PA');
  assert.equal(maskInviteCodeInput('o!l u'), '01');
});

test('reads a pasted link, token or code', () => {
  const token = 'A'.repeat(20) + '-_' + 'b'.repeat(21);
  assert.equal(isInviteToken(token), true);
  assert.deepEqual(parseInviteInput(`https://clube.example/convite/${token}?x=1`), { kind: 'token', value: token });
  assert.deepEqual(parseInviteInput(` ${token} `), { kind: 'token', value: token });
  assert.deepEqual(parseInviteInput('k7qx-m2pa'), { kind: 'code', value: 'K7QXM2PA' });
  assert.equal(parseInviteInput('https://clube.example/convite/curto'), null);
  assert.equal(parseInviteInput('qualquer coisa'), null);
  assert.equal(parseInviteInput(`https://clube.example/convite/${token}x`), null, 'a 44-character token inside a link is not cut down to 43');
  assert.deepEqual(parseInviteInput(`https://clube.example/convite/${token}/extra`), { kind: 'token', value: token });
  assert.equal(parseInviteInput('https://outro.example/convite/K7QX-M2PA'), null, 'a code is read only when typed alone, never out of a link');
  assert.equal(parseInviteInput('https://outro.example/K7QXM2PA'), null);
});

test('invite status: revoked, expired, exhausted, active', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  const base = { revoked_at: null, expires_at: null, max_uses: null, uses: 40 };
  assert.equal(inviteStatus(base, now), 'active', 'never expires, unlimited');
  assert.equal(inviteStatus({ ...base, max_uses: 40 }, now), 'exhausted');
  assert.equal(inviteStatus({ ...base, expires_at: '2026-11-24T11:59:59Z' }, now), 'expired');
  assert.equal(inviteStatus({ ...base, expires_at: '2026-11-24T12:00:01Z' }, now), 'active');
  assert.equal(inviteStatus({ ...base, expires_at: '2026-11-01T00:00:00Z', revoked_at: '2026-11-02T00:00:00Z' }, now), 'revoked');
});

test('invite texts: expiry, uses, title, block and share', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.equal(inviteExpiryText(null, now), 'Não expira');
  assert.equal(inviteExpiryText('2026-12-10T12:20:00Z', now), 'Expira em 20 min');
  assert.equal(inviteExpiryText('2026-12-11T12:00:00Z', now), 'Expira em 24 h');
  assert.equal(inviteExpiryText('2026-12-17T12:00:00Z', now), 'Expira em 7 dias');
  assert.equal(inviteExpiryText('2026-12-10T11:00:00Z', now), 'Expirado');
  assert.equal(inviteUsesText(1, 1), '1 de 1 uso');
  assert.equal(inviteUsesText(2, 10), '2 de 10 usos');
  assert.equal(inviteUsesText(0, null), 'Nenhum uso · ilimitado');
  assert.equal(inviteUsesText(1, null), '1 uso · ilimitado');
  assert.equal(inviteTitle({ email: 'a@b.c', has_code: true }), 'Para a@b.c');
  assert.equal(inviteTitle({ email: null, has_code: true }), 'Link e código');
  assert.equal(inviteTitle({ email: null, has_code: false }), 'Só link');
  assert.equal(inviteBlockText({ membership: 'banned', requires_email: false }), 'Sua participação neste clube foi bloqueada por um administrador.');
  assert.equal(inviteBlockText({ membership: null, requires_email: true }), 'Este convite vale só para o e-mail convidado. Entre com essa conta.');
  assert.equal(inviteBlockText({ membership: 'left', requires_email: false }), null);
  assert.deepEqual(inviteShareMessage({ clubName: 'Clube X', code: 'K7QX-M2PA' }), {
    title: 'Convite para Clube X',
    text: 'Entre no Clube X no Clube do Jogo. Código: K7QX-M2PA',
  });
  assert.equal(inviteShareMessage({ clubName: 'Clube X' }).text, 'Entre no Clube X no Clube do Jogo.');
  assert.equal(inviteJoinedMessage({ already_member: true, name: 'X' }), 'Você já participa de X');
  assert.equal(inviteJoinedMessage({ already_member: false, name: 'X' }), 'Você entrou em X');
  assert.equal(inviteCodeFieldValue('k7qxm2'), 'K7QX-M2');
  assert.equal(inviteCodeFieldValue(' https://x/convite/abc '), 'https://x/convite/abc', 'pasted links pass through');
  assert.equal(expiryOptionLabel(null), 'Nunca');
  assert.equal(expiryOptionLabel(604800), '7 dias');
});
