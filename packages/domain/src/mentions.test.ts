import assert from 'node:assert/strict';
import test from 'node:test';
import { extractMentionIds, filterMentionCandidates, insertMention, mentionMarkup, mentionName, mentionQueryAt, mentionsToPlainText, parseMentions } from './mentions';

const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';

test('markup round trip: @[Name](uuid) <-> ids', () => {
  const body = `Oi ${mentionMarkup({ id: ANA, name: 'Ana Ribeiro' })} e ${mentionMarkup({ id: BRUNO.toUpperCase(), name: 'Bruno' })}, e de novo ${mentionMarkup({ id: ANA, name: 'Ana' })}!`;
  assert.equal(body, `Oi @[Ana Ribeiro](${ANA}) e @[Bruno](${BRUNO}), e de novo @[Ana](${ANA})!`);
  assert.deepEqual(extractMentionIds(body), [ANA, BRUNO], 'unique, in order, lower case');
  assert.equal(mentionsToPlainText(body), 'Oi @Ana Ribeiro e @Bruno, e de novo @Ana!');
  assert.deepEqual(extractMentionIds('sem menções, só @texto e e-mail@dominio'), []);
  assert.deepEqual(extractMentionIds('@[Quebrado](nao-e-uuid) @[Sem fechar](11111111'), []);
});

test('names cannot break the markup', () => {
  assert.equal(mentionName('  Ana [admin]\n Ribeiro '), 'Ana admin Ribeiro');
  assert.equal(mentionName(''), 'Membro');
  assert.equal(mentionName(null), 'Membro');
  assert.equal(mentionName('x'.repeat(150)).length, 100);
  assert.deepEqual(extractMentionIds(mentionMarkup({ id: ANA, name: 'A](x) @[B' })), [ANA]);
});

test('segments for rendering mark mentions the server did not keep', () => {
  const body = `A ${mentionMarkup({ id: ANA, name: 'Ana' })} B ${mentionMarkup({ id: BRUNO, name: 'Bruno' })}`;
  assert.deepEqual(parseMentions(body, [ANA]), [
    { type: 'text', text: 'A ' },
    { type: 'mention', id: ANA, name: 'Ana', text: '@Ana', active: true },
    { type: 'text', text: ' B ' },
    { type: 'mention', id: BRUNO, name: 'Bruno', text: '@Bruno', active: false },
  ]);
  assert.deepEqual(parseMentions('só texto'), [{ type: 'text', text: 'só texto' }]);
  assert.equal(parseMentions(body).filter(s => s.type === 'mention' && s.active).length, 2, 'without a list every mention is active');
  assert.deepEqual(parseMentions(''), []);
});

test('typing "@" opens the picker and choosing a member inserts the markup', () => {
  assert.deepEqual(mentionQueryAt('Oi @an', 6), { start: 3, query: 'an' });
  assert.deepEqual(mentionQueryAt('@', 1), { start: 0, query: '' });
  assert.equal(mentionQueryAt('email@an', 8), null, 'not after a word');
  assert.equal(mentionQueryAt('Oi @ana ribeiro', 15), null, 'a space ends the query');
  const inserted = insertMention('Oi @an, tudo bem?', 6, { id: ANA, name: 'Ana Ribeiro' });
  assert.deepEqual(inserted, { body: `Oi @[Ana Ribeiro](${ANA}) , tudo bem?`, caret: 3 + `@[Ana Ribeiro](${ANA}) `.length });
  assert.equal(insertMention('sem arroba', 5, { id: ANA, name: 'Ana' }), null);
});

test('member picker ignores accents and case, matching any name part', () => {
  const members = [{ id: '1', name: 'Fábio Lima' }, { id: '2', name: 'Ana Ribeiro' }, { id: '3', name: 'Gabriela Souza' }, { id: '4', name: null }];
  assert.deepEqual(filterMentionCandidates(members, 'fab').map(m => m.id), ['1']);
  assert.deepEqual(filterMentionCandidates(members, 'RIB').map(m => m.id), ['2']);
  assert.deepEqual(filterMentionCandidates(members, '').map(m => m.id), ['1', '2', '3', '4']);
  assert.deepEqual(filterMentionCandidates(members, 'a', 1).map(m => m.id), ['2']);
});
