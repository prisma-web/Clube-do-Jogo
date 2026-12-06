import assert from 'node:assert/strict';
import test from 'node:test';
import type { CommunityLog, ExploreFriends, ExploreHome } from '@clube-do-jogo/domain';
import { friendRows, homeRows } from '../../apps/mobile/src/features/home/home-rows';

const game = { id: 'g1', title: 'Hades II', image_url: null, release_year: 2025 };
const ana = { id: 'ana', name: 'Ana', avatar_url: null };
const bia = { id: 'bia', name: 'Bia', avatar_url: null };
const log: CommunityLog = {
  kind: 'log',
  id: 'l1',
  created_at: '2026-12-01T12:00:00Z',
  user: ana,
  game,
  log: { played_on: '2026-12-01', status_after: 'completed', rating: 9, liked: true, review: null, spoiler: false, platform: null, replay: false, visibility: 'public' },
};
const quietHome: ExploreHome = { posts: [], trending: [], reviews: [], lists: [], people: [], recent: [], upcoming: [] };
const quietFriends: ExploreFriends = { friends: 0, playing: [], activity: [], lists: [] };

test('the club and GOTY stay in place while the rest of Início loads', () => {
  const loading = homeRows(undefined, true).map(row => row.kind);
  assert.deepEqual(loading.slice(0, 3), ['club', 'votes', 'goty']);
  assert.ok(loading.slice(3).every(kind => kind === 'skeleton') && loading.length > 3);
  assert.deepEqual(homeRows(quietHome, false).map(row => row.kind), ['club', 'votes', 'goty']);
});

test('Início sections follow the approved order and open the matching search', () => {
  const rows = homeRows({
    ...quietHome,
    posts: [{ id: 'p1', title: 'Novidade', summary: null, cover_url: null, link: null, published_at: null }],
    trending: [{ game, people: 3 }],
    reviews: [log],
    recent: [{ ...game, duration_hours: null, description: null }],
    upcoming: [{ ...game, duration_hours: null, description: null }],
  }, false);
  assert.deepEqual(rows.map(row => row.key), ['club', 'votes', 'goty', 'post:p1', 'recent', 'trending', 'title:Resenhas', 'log:l1', 'upcoming']);
  assert.deepEqual(rows.flatMap(row => (row.kind === 'games' ? [row.target] : [])), [{ ordem: 'recent' }, undefined, { ordem: 'anticipated' }]);
});

test('two friends playing the same game are two cards with their names', () => {
  const since = '2026-12-01T12:00:00Z';
  const [playing] = friendRows({ ...quietFriends, friends: 2, playing: [{ user: ana, game, since }, { user: bia, game, since }] }, false);
  assert.equal(playing.kind, 'games');
  assert.deepEqual(playing.kind === 'games' && playing.items.map(({ key, note }) => [key, note]), [['ana:g1', 'Ana'], ['bia:g1', 'Bia']]);
  assert.deepEqual(friendRows(quietFriends, false), []);
});
