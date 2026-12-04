import assert from 'node:assert/strict';
import test from 'node:test';
import { profileDiaryNumbers, profileDiarySummary, profileHighlights, profileNumbers } from './profile-view';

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
