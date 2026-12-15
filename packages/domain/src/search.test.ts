import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogRankSql, normalizeSearch, searchQueries, searchQueriesSql, searchRank } from './search';

const titles = [
  'Metal Gear Solid: Portable Ops',
  'Monster Hunter Portable 3rd',
  'Castlevania: Portrait of Ruin',
  'Nintendo Switch Sports',
  'Transport Tycoon Deluxe',
  'Portal',
  'Portal 2',
  'Wii Sports',
  'Port Royale',
  'Pokémon Ruby and Sapphire',
  'The Legend of Zelda: Ocarina of Time',
  'Grand Theft Auto V',
  'Grand Theft Auto: Vice City Stories',
];
function search(query: string) {
  return titles
    .map((title, order) => ({ title, order, rank: searchRank(query, [title]) }))
    .filter((row) => row.rank !== null)
    .sort((a, b) => a.rank! - b.rank! || a.order - b.order)
    .map((row) => row.title);
}

test('"Port" puts Portal and Portal 2 first, then word starts, then substrings', () => {
  const found = search('Port');
  assert.deepEqual(found.slice(0, 3), ['Portal', 'Portal 2', 'Port Royale']);
  assert.ok(found.indexOf('Metal Gear Solid: Portable Ops') < found.indexOf('Nintendo Switch Sports'));
  assert.equal(found.at(-1), 'Wii Sports');
});

test('an exact title wins over more popular titles that start with it', () => {
  assert.deepEqual(search('portal').slice(0, 2), ['Portal', 'Portal 2']);
  assert.equal(searchRank('Portal', ['Portal']), 0);
  assert.equal(searchRank('portal', ['Portal 2']), 1);
});

test('accents, case and punctuation do not matter', () => {
  assert.equal(normalizeSearch('  Pokémon: Ruby & Sapphire™ '), 'pokemon ruby sapphire');
  assert.deepEqual(search('pokemon ruby'), ['Pokémon Ruby and Sapphire']);
  assert.deepEqual(search('ZELDA ocarina'), ['The Legend of Zelda: Ocarina of Time']);
});

test('initials and alternative titles match', () => {
  assert.deepEqual(search('gta'), ['Grand Theft Auto V', 'Grand Theft Auto: Vice City Stories']);
  assert.equal(searchRank('ocarina', ['The Legend of Zelda: Ocarina of Time', 'OoT']), 2);
  assert.equal(searchRank('oot', ['The Legend of Zelda: Ocarina of Time', 'OoT']), 0);
});

test('a typo still finds the game, after every closer match', () => {
  assert.deepEqual(search('portla').slice(0, 2), ['Portal', 'Portal 2']);
  assert.deepEqual(search('zelda ocrina'), ['The Legend of Zelda: Ocarina of Time']);
  assert.equal(searchRank('pr', ['Portal']), null);
  assert.equal(searchRank('xyzzy', ['Portal']), null);
});

test('an empty query matches everything, and the SQL rank takes its parameters', () => {
  assert.equal(searchRank('  ', ['Portal']), 0);
  const sql = catalogRankSql('i.title', 'i.aliases', [{ text: '$9::text', tokens: '$10', prefix: '$9::text', inner: '$9::text' }]);
  assert.match(sql, /\$9::text/);
  assert.match(sql, /unnest\(\$10::text\[\]\)/);
  assert.match(sql, /strict_word_similarity/);
  assert.doesNotMatch(sql, /LEAST/);
});

const sequels = ['The Witcher IV', 'Humankind II', 'Kingdom Hearts IV', 'Final Fantasy VII', 'Grand Theft Auto V', 'Mega Man 10', 'Witcher 3'];

test('a written number finds the title with its roman numeral, at the tier the numeral would reach plus a tie-break', () => {
  assert.equal(searchRank('the witcher 4', ['The Witcher IV']), 0.05);
  assert.equal(searchRank('witcher 4', ['The Witcher IV']), 2.05);
  assert.equal(searchRank('humankind 2', ['Humankind II']), 0.05);
  assert.equal(searchRank('kingdom hearts 4', ['Kingdom Hearts IV']), 0.05);
  assert.equal(searchRank('final fantasy 7', ['Final Fantasy VII']), 0.05);
  assert.equal(searchRank('grand theft auto 5', ['Grand Theft Auto V']), 0.05);
  assert.equal(searchRank('humankind 2', ['Humankind II']), (searchRank('humankind ii', ['Humankind II']) ?? NaN) + 0.05);
  assert.equal(searchRank('final fantasy 30', ['Final Fantasy XXX']), 0.05);
});

test('a roman numeral finds the title written with the number, and aliases count too', () => {
  assert.equal(searchRank('witcher iii', ['Witcher 3']), 0.05);
  assert.equal(searchRank('mega man xi', ['Mega Man 11']), 0.05);
  assert.equal(searchRank('gta 5', ['Grand Theft Auto V', 'GTA V']), 0.05);
  assert.equal(searchRank('witcher 4', ['Wiedźmin', 'The Witcher IV']), 2.05);
});

test('the numeral must be a whole word: never a prefix, never inside a word, and a typo does not count', () => {
  assert.equal(searchRank('grand theft auto 5', ['Grand Theft Auto: Vice City']), null);
  assert.equal(searchRank('4', ['Ivory Tower']), null);
  assert.equal(searchRank('4', ['Rocky IV']), 2.05);
  assert.equal(searchRank('2', ['Hawaii Party']), null);
  assert.equal(searchRank('witcher 4', ['Witchery']), null);
  assert.equal(searchRank('rocky 23', ['Rocky XXII']), null);
  assert.deepEqual(searchQueries('rocky 23').at(-1)?.tokens, ['rocky', 'xxiii ']);
});

test('single letters i, v and x are never read as numbers, and 1 is never written as i', () => {
  assert.equal(searchRank('x men', ['X-Men']), 0);
  assert.equal(searchRank('mega man x', ['Mega Man 10']), null);
  assert.equal(searchRank('gta v', ['Grand Theft Auto 5']), null);
  assert.equal(searchRank('i am setsuna', ['1 Am Setsuna']), null);
  assert.equal(searchRank('setsuna 1', ['I Am Setsuna']), null);
  assert.equal(searchRank('final fantasy 10', ['Final Fantasy X']), 0.05);
  assert.equal(searchRank('mega man 10', ['Mega Man X']), 0.05);
  assert.equal(searchRank('mega man 10', ['Mega Man 10']), 0);
  assert.equal(searchQueries('i am v x').length, 1);
});

test('only 2 to 30 and ii to xxx are numerals, without leading zeros', () => {
  assert.equal(searchQueries('game 31').length, 1);
  assert.equal(searchQueries('game xxxi').length, 1);
  assert.equal(searchQueries('game 04').length, 1);
  assert.equal(searchQueries('game 0').length, 1);
  assert.equal(searchQueries('fifa 23').at(-1)?.text, 'fifa xxiii');
  assert.equal(searchQueries('vi').at(-1)?.text, '6');
});

test('a numeral search keeps every literal match', () => {
  for (const title of sequels) assert.ok(searchRank(normalizeSearch(title), [title]) === 0, title);
  assert.equal(searchRank('portal 2', ['Portal 2']), 0);
  assert.equal(searchRank('port', ['Portal 2']), 1);
});

test('the SQL rank takes the numeral variant as its own bound query and keeps the best tier', () => {
  const values: unknown[] = [];
  const param = (value: unknown, cast: string) => `$${values.push(value)}::${cast}`;
  const queries = searchQueriesSql('witcher 4', param);
  assert.deepEqual(values, ['witcher 4', ['witcher', '4'], 'witcher iv', 'witcher iv ', ['witcher', 'iv ']]);
  assert.match(catalogRankSql('i.title', 'i.aliases', queries), /^LEAST\(/);
  assert.equal(searchQueriesSql('zelda', () => '$1::text').length, 1);
});
