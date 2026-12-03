import assert from 'node:assert/strict';
import test from 'node:test';
import { profileDiaryNumbers, profileDiarySummary, profileNumbers } from './profile-view';

test('profile numbers leave zeros out, agree in number and group thousands', () => {
  assert.deepEqual(profileNumbers({ logs: 0, followers: 0, following: 0 }), []);
  assert.deepEqual(profileNumbers({ logs: 1, followers: 0, following: 3 }), [
    { key: 'logs', value: '1', label: 'registro' },
    { key: 'following', value: '3', label: 'seguindo' },
  ]);
  assert.deepEqual(profileNumbers({ logs: 1234, followers: 1, following: 9876 }).map(item => `${item.value} ${item.label}`), [
    '1.234 registros',
    '1 seguidor',
    '9.876 seguindo',
  ]);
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
