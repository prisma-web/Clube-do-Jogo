import assert from 'node:assert/strict';
import test from 'node:test';
import { formatInviteCode, INVITE_CODE_ALPHABET, inviteStatus, isInviteToken, maskInviteCodeInput, normalizeInviteCode, parseInviteInput } from './invites';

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
