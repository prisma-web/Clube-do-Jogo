import assert from 'node:assert/strict';
import test from 'node:test';
import { LEGAL_DOCUMENTS } from './legal';
import { ACCOUNT_DELETION_ANCHOR, deletionRequestMailto, EMAIL_CODE_ANCHOR, problemReportMailto, SUPPORT_EMAIL, SUPPORT_SECTIONS } from './support';

const technical = {
  version: 'Site 15a28b1',
  system: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143 & cia #1?x=1',
  device: null,
  theme: 'original',
  language: 'pt-BR',
  timeZone: 'America/Sao_Paulo',
  openedAt: '2026-12-21T23:00:00.000Z',
};

function opened(href: string) {
  const url = new URL(href);
  return { to: url.pathname, fields: [...url.searchParams.keys()], subject: url.searchParams.get('subject'), body: url.searchParams.get('body') ?? '' };
}

test('the anchors used by the store listing and the sign-in screen exist once each', () => {
  assert.equal(ACCOUNT_DELETION_ANCHOR, 'excluir-conta');
  const ids = SUPPORT_SECTIONS.map((section) => section.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes(ACCOUNT_DELETION_ANCHOR));
  assert.ok(ids.includes(EMAIL_CODE_ANCHOR));
});

test('a problem report opens an email to support with the technical block intact', () => {
  const mail = opened(problemReportMailto(technical));
  assert.equal(mail.to, SUPPORT_EMAIL);
  assert.deepEqual(mail.fields, ['subject', 'body']);
  assert.equal(mail.subject, 'Problema no Clube do Jogo');
  assert.ok(mail.body.includes('Versão: Site 15a28b1\r\n'));
  assert.ok(mail.body.includes(`Sistema: ${technical.system}\r\n`));
  assert.ok(mail.body.includes('Fuso horário: America/Sao_Paulo\r\n'));
  assert.ok(!mail.body.includes('Aparelho'));
  assert.ok(!/[^\r]\n/.test(mail.body));
  assert.ok(opened(problemReportMailto({ ...technical, device: 'Pixel 9' })).body.includes('Aparelho: Pixel 9'));
});

test('a problem report still opens without the technical block', () => {
  const mail = opened(problemReportMailto());
  assert.equal(mail.to, SUPPORT_EMAIL);
  assert.ok(!mail.body.includes('Informações técnicas'));
});

test('a deletion request opens an email to support with its own subject', () => {
  const mail = opened(deletionRequestMailto());
  assert.equal(mail.to, SUPPORT_EMAIL);
  assert.equal(mail.subject, 'Excluir minha conta');
});

test('the legal texts name the support address and no longer promise it for later', () => {
  const text = JSON.stringify(LEGAL_DOCUMENTS);
  assert.ok(!/canal (externo )?de suporte/.test(text));
  assert.ok(JSON.stringify(LEGAL_DOCUMENTS.comunidade).includes(SUPPORT_EMAIL));
  assert.ok(JSON.stringify(LEGAL_DOCUMENTS.termos).includes(SUPPORT_EMAIL));
  assert.ok(JSON.stringify(LEGAL_DOCUMENTS.privacidade).includes('canal LGPD'), 'the LGPD channel is still open');
});

test('the deletion section tells what outlives the account instead of promising it is unlinked', () => {
  const deletion = JSON.stringify(SUPPORT_SECTIONS.find((section) => section.id === ACCOUNT_DELETION_ANCHOR));
  assert.ok(!deletion.includes('sem ligação com a sua conta'), 'audit payloads and ranking snapshots keep the account id');
  for (const kept of ['votações encerradas', 'identificador interno', 'mencionaram você', 'desfazer', 'cópias de segurança', 'no seu aparelho']) {
    assert.ok(deletion.includes(kept), kept);
  }
});
