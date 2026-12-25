import assert from 'node:assert/strict';
import test from 'node:test';
import type { CommunityLog, PlayingNow } from './explore';
import {
  activityVerb,
  FEED_GAMES_SHOWN,
  feedDayTitle,
  feedMoreLabel,
  groupActivityByDay,
  playingGroups,
  playingNames,
  sinceLabel,
  splitFeedGames,
} from './feed-days';

const NOW = new Date('2026-12-24T15:00:00Z');

const user = (id: string, name: string | null) => ({ id, name: name ?? '', avatar_url: null, avatar_crop: null });
const entry = (id: string, created_at: string): CommunityLog => ({
  kind: 'log',
  id,
  created_at,
  user: user('u1', 'Ana'),
  game: { id: `g-${id}`, title: id, image_url: null, release_year: 2024 },
  log: {
    played_on: '2026-12-24', status_after: null, rating: null, review: null, spoiler: false, platform: null, replay: false,
    visibility: 'public', started_on: null, started_precision: 'day', ended_precision: 'day',
  },
});

test('a day title leads with Hoje, Ontem or the short date, then the weekday', () => {
  assert.equal(feedDayTitle('2026-12-24', '2026-12-24'), 'Hoje · quinta');
  assert.equal(feedDayTitle('2026-12-23', '2026-12-24'), 'Ontem · quarta');
  assert.equal(feedDayTitle('2026-12-22', '2026-12-24'), '22 de dez. · terça');
  assert.equal(feedDayTitle('2026-12-20', '2026-12-24'), '20 de dez. · domingo');
  assert.equal(feedDayTitle('2025-12-31', '2026-12-24'), '31 de dez. de 2025 · quarta');
});

test('activity is grouped by club-timezone day in the order it arrives', () => {
  const days = groupActivityByDay(
    [entry('a', '2026-12-24T12:00:00Z'), entry('b', '2026-12-24T02:30:00Z'), entry('c', '2026-12-23T20:00:00Z'), entry('d', '2026-12-22T09:00:00Z')],
    NOW,
  );
  assert.deepEqual(
    days.map(({ key, title, items }) => [key, title, items.map(({ id }) => id)]),
    [
      ['2026-12-24', 'Hoje · quinta', ['a']],
      ['2026-12-23', 'Ontem · quarta', ['b', 'c']],
      ['2026-12-22', '22 de dez. · terça', ['d']],
    ],
  );
  assert.deepEqual(groupActivityByDay([], NOW), []);
});

test('a registro with many games shows the first four and keeps the rest for the accordion', () => {
  const games = Array.from({ length: 7 }, (_, n) => n);
  assert.equal(FEED_GAMES_SHOWN, 4);
  assert.deepEqual(splitFeedGames(games), { visible: [0, 1, 2, 3], rest: [4, 5, 6] });
  assert.deepEqual(splitFeedGames([1, 2]), { visible: [1, 2], rest: [] });
  assert.deepEqual(splitFeedGames([1, 2, 3, 4]).rest, []);
  assert.equal(feedMoreLabel(3), 'Ver mais 3 jogos');
  assert.equal(feedMoreLabel(1), 'Ver mais 1 jogo');
});

test('the card header verb follows the registro', () => {
  const base = { status_after: null, replay: false, rating: null, review: null } as const;
  assert.equal(activityVerb({ ...base, review: 'boa' }), 'escreveu uma análise');
  assert.equal(activityVerb({ ...base, status_after: 'playing' }), 'começou a jogar');
  assert.equal(activityVerb({ ...base, rating: 4 }), 'deu nota');
  assert.equal(activityVerb(base), 'registrou');
});

const playing = (gameId: string, userId: string, name: string | null, since = '2026-12-12T10:00:00Z'): PlayingNow => ({
  user: user(userId, name),
  game: { id: gameId, title: gameId, image_url: null, release_year: 2024 },
  since,
});

test('friends playing the same game share one group, once each', () => {
  const groups = playingGroups([playing('hades', 'a', 'Ana Souza'), playing('balatro', 'b', null), playing('hades', 'c', 'Bruno'), playing('hades', 'a', 'Ana Souza')]);
  assert.deepEqual(groups.map(({ game, people }) => [game.id, people.map(({ user: { id } }) => id)]), [['hades', ['a', 'c']], ['balatro', ['b']]]);
  assert.equal(playingNames(groups[0].people), 'Ana e Bruno');
  assert.equal(playingNames(groups[1].people), 'Alguém');
  assert.equal(playingNames([...groups[0].people, ...groups[1].people]), 'Ana, Bruno e Alguém');
});

test('since says hoje, ontem or the short date', () => {
  assert.equal(sinceLabel('2026-12-24T10:00:00Z', NOW), 'Desde hoje');
  assert.equal(sinceLabel('2026-12-23T10:00:00Z', NOW), 'Desde ontem');
  assert.equal(sinceLabel('2026-12-12T10:00:00Z', NOW), 'Desde 12 de dez.');
});
