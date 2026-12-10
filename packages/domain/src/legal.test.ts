import assert from 'node:assert/strict';
import test from 'node:test';
import { isLegalPage, LEGAL_PAGES, legalDocument, otherLegalPages } from './legal';

test('legal documents exist for every linked page', () => {
  assert.deepEqual(LEGAL_PAGES, ['privacidade', 'termos', 'comunidade']);
  assert.equal(legalDocument('termos')?.title, 'Termos de uso');
  assert.equal(legalDocument('comunidade')?.title, 'Diretrizes da comunidade');
  for (const page of LEGAL_PAGES) assert.ok((legalDocument(page)?.sections.length ?? 0) > 0);
});

test('unknown pages have no document', () => {
  assert.equal(legalDocument('toString'), null);
  assert.equal(legalDocument(undefined), null);
  assert.equal(isLegalPage('constructor'), false);
});

test('otherLegalPages lists the remaining documents', () => {
  assert.deepEqual(otherLegalPages('termos'), [
    { page: 'privacidade', title: 'Privacidade' },
    { page: 'comunidade', title: 'Diretrizes da comunidade' },
  ]);
});
