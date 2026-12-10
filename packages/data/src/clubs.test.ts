import assert from 'node:assert/strict';
import test from 'node:test';
import { sortClubsByName, type ClubMembership } from './clubs';

function club(id: string, name: string, joinedAt: string): ClubMembership {
  return { id, name, slug: id, role: 'member', joinedAt };
}

const catalogo = club('a', 'Catálogo', '2026-01-01T00:00:00Z');
const indie = club('b', 'indie', '2026-02-01T00:00:00Z');
const retro = club('c', 'Retrô', '2026-03-01T00:00:00Z');

test('sortClubsByName orders by name in pt-BR without mutating the input', () => {
  const input = [retro, indie, catalogo];
  assert.deepEqual(sortClubsByName(input).map(item => item.id), ['a', 'b', 'c']);
  assert.deepEqual(input.map(item => item.id), ['c', 'b', 'a']);
});

test('sortClubsByName breaks name ties by id', () => {
  const twin = club('0', 'indie', '2026-04-01T00:00:00Z');
  assert.deepEqual(sortClubsByName([indie, twin]).map(item => item.id), ['0', 'b']);
});
