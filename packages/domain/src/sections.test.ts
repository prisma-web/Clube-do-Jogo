import assert from 'node:assert/strict';
import test from 'node:test';
import { quickVotingHref } from './sections';

test('pending votes open the club voting tab with the quick deck', () => {
  assert.equal(quickVotingHref('turma'), '/c/turma?aba=votacao&rapida=iniciar');
});
