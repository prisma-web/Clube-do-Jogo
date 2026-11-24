import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogRankSql, normalizeSearch, searchRank } from './search';

/** Titles in the catalog's popularity order (the tie-break), ranked for a query like the catalog does. */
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
  const sql = catalogRankSql('i.title', 'i.aliases', '$9::text', '$10');
  assert.match(sql, /\$9::text/);
  assert.match(sql, /unnest\(\$10::text\[\]\)/);
  assert.match(sql, /strict_word_similarity/);
});
