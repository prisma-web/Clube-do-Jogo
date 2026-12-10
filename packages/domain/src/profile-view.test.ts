import assert from 'node:assert/strict';
import test from 'node:test';
import {
  latestPerGame,
  PROFILE_RECENT,
  profileDiaryNumbers,
  profileDiarySummary,
  profileHighlights,
  profileNumbers,
  profileSections,
  profileSubPath,
} from './profile-view';

test('profile numbers always show both sides, agree in number and group thousands', () => {
  assert.deepEqual(profileNumbers({ followers: 0, following: 3 }), [
    { key: 'followers', value: '0', label: 'seguidores' },
    { key: 'following', value: '3', label: 'seguindo' },
  ]);
  assert.deepEqual(profileNumbers({ followers: 1, following: 9876 }).map(item => `${item.value} ${item.label}`), [
    '1 seguidor',
    '9.876 seguindo',
  ]);
});

test('finished games stand out only when there are some', () => {
  assert.deepEqual(profileHighlights({ finished: 0, average_rating: null }), { finished: null, averageStars: null });
  assert.deepEqual(profileHighlights({ finished: 1, average_rating: 8.4 }), { finished: { value: '1', label: 'jogo finalizado' }, averageStars: '4,2' });
  assert.equal(profileHighlights({ finished: 1200, average_rating: 7 }).finished?.value, '1.200');
});

test('the diary summary leaves zeros out and agrees in number', () => {
  assert.equal(profileDiarySummary({ games_this_year: 0, finished: 0, reviews: 0 }, 2026), '');
  assert.equal(profileDiarySummary({ games_this_year: 7, finished: 1, reviews: 0 }, 2026), '7 jogos em 2026 · 1 finalizado');
  assert.equal(profileDiarySummary({ games_this_year: 1, finished: 6, reviews: 2 }, 2026), '1 jogo em 2026 · 6 finalizados · 2 resenhas');
});

test('diary numbers pair each count with its label and leave zeros out', () => {
  assert.deepEqual(profileDiaryNumbers({ games_this_year: 7, finished: 1, reviews: 0 }, 2026), [
    { key: 'games_this_year', value: '7', label: 'jogos em 2026' },
    { key: 'finished', value: '1', label: 'finalizado' },
  ]);
});

const entry = (id: string, gameId: string, review: string | null = null) => ({ id, game: { id: gameId }, review });

test('profile sub-pages are addressed by the encoded profile id', () => {
  assert.equal(profileSubPath('ana souza', 'resenhas'), '/perfil/ana%20souza/resenhas');
});

test('latest per game keeps the first (newest) registro of each game', () => {
  assert.deepEqual(latestPerGame([entry('1', 'zelda'), entry('2', 'mario'), entry('3', 'zelda')]).map(item => item.id), ['1', '2']);
});

test('profile sections cap each block and offer more only when something is hidden', () => {
  const entries = Array.from({ length: 12 }, (_, index) => entry(`r${index}`, `g${index}`, index < 4 ? 'boa' : null));
  const lists = Array.from({ length: 5 }, (_, index) => ({ id: `l${index}`, visibility: 'public' as const }));
  const view = profileSections(entries, false, lists);
  assert.equal(view.games.title, 'Últimos jogos');
  assert.equal(view.games.items.length, PROFILE_RECENT.games);
  assert.equal(view.games.more, true);
  assert.deepEqual(view.reviews.items.map(item => item.id), ['r0', 'r1', 'r2']);
  assert.equal(view.reviews.more, true);
  assert.equal(view.lists.title, 'Listas públicas');
  assert.equal(view.lists.items.length, PROFILE_RECENT.lists);
  assert.equal(view.lists.more, true);

  const small = profileSections([entry('a', 'zelda', 'ótimo'), entry('b', 'zelda')], false, [{ visibility: 'followers' as const }]);
  assert.deepEqual(small.games.items.map(item => item.id), ['a']);
  assert.equal(small.games.more, true, 'a second registro of the same game lives in the full diary');
  assert.equal(small.reviews.more, false);
  assert.equal(small.lists.title, 'Listas');
  assert.equal(small.lists.more, false);

  const paged = profileSections([entry('a', 'zelda')], true, []);
  assert.equal(paged.games.more, true);
  assert.equal(paged.reviews.more, true);
  assert.deepEqual(paged.lists, { title: 'Listas públicas', items: [], more: false });
});
