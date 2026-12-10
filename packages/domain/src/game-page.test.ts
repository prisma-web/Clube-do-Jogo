import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gameClubRelationHref,
  gameClubRelationView,
  gameGalleryImages,
  gameNeedsMedia,
  orderedGamePlatforms,
  shortMonthLabel,
  youtubeVideoId,
  type GameClubRelationSource,
} from './game-page';

test('youtubeVideoId reads watch, short and embed links', () => {
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=91t0ha9x0AE'), '91t0ha9x0AE');
  assert.equal(youtubeVideoId('https://youtu.be/abc123'), 'abc123');
  assert.equal(youtubeVideoId('https://www.youtube-nocookie.com/embed/xyz?rel=0'), 'xyz');
  assert.equal(youtubeVideoId('not a url'), null);
  assert.equal(youtubeVideoId(null), null);
  assert.equal(youtubeVideoId('https://youtu.be/'), null);
});

test('gameGalleryImages drops the cover, blanks and repeats', () => {
  assert.deepEqual(gameGalleryImages({ image_url: 'c.jpg', screenshot_urls: ['a.jpg', 'c.jpg', '', 'a.jpg', 'b.jpg'] }), ['a.jpg', 'b.jpg']);
  assert.deepEqual(gameGalleryImages({ image_url: null, screenshot_urls: null }), []);
});

test('orderedGamePlatforms merges labels, marks owned by catalog id or igdb id, owned first', () => {
  const chips = orderedGamePlatforms(
    { platforms: ['PC (Microsoft Windows)', 'PlayStation 5', 'PS5', 'Strange Console'], platform_ids: [6, 167, 167, 999] },
    new Set([167, 999]),
  );
  assert.deepEqual(
    chips.map(({ label, owned }) => [label, owned]),
    [
      ['PS5', true],
      ['Strange Console', true],
      ['Windows', false],
    ],
  );
  assert.deepEqual(orderedGamePlatforms({ platforms: null }, new Set()), []);
});

const relation = (overrides: Partial<GameClubRelationSource>): GameClubRelationSource => ({
  kind: 'current',
  club_id: 'c1',
  club_name: 'Clube',
  club_slug: 'clube-x',
  month: '2026-11',
  would_play: null,
  ...overrides,
});

test('club relations read like the web: titles, details and links', () => {
  assert.deepEqual(gameClubRelationView(relation({})), { key: 'current:c1:2026-11', kind: 'current', clubName: 'Clube', href: '/c/clube-x', title: 'Jogo de novembro', detail: 'Ciclo atual' });
  const voting = gameClubRelationView(relation({ kind: 'voting', would_play: 1 }));
  assert.equal(voting.title, 'Na votação');
  assert.equal(voting.detail, '1 jogaria');
  assert.equal(voting.href, '/c/clube-x?aba=votacao');
  assert.equal(gameClubRelationView(relation({ kind: 'voting', would_play: null })).detail, '0 jogariam');
  const past = gameClubRelationView(relation({ kind: 'past', month: '2025-03' }));
  assert.equal(past.title, 'Jogo de março de 2025');
  assert.equal(past.detail, 'Ciclo encerrado');
  assert.equal(past.href, '/c/clube-x/ciclos/2025-03');
  const weekly = gameClubRelationView(relation({ kind: 'past', month: '2025-03', started_at: '2025-03-01T00:00:00Z', ends_at: '2025-03-08T00:00:00Z' }));
  assert.equal(weekly.title, 'Jogo da semana');
  assert.equal(weekly.detail, 'mar 2025');
  assert.equal(gameClubRelationHref({ kind: 'current', club_slug: 'a b', month: '2026-01' }), '/c/a%20b');
});

test('shortMonthLabel matches the pt-BR short month the web printed', () => {
  assert.equal(shortMonthLabel('2026-12'), 'dez 2026');
  assert.equal(shortMonthLabel('2026-01'), 'jan 2026');
});

test('gameNeedsMedia asks the server only for incomplete catalog games', () => {
  const full = { custom_club_id: null, screenshot_urls: ['a', 'b', 'c'], genres: ['RPG'], platforms: ['PC'], platform_ids: [6] };
  assert.equal(gameNeedsMedia(full), false);
  assert.equal(gameNeedsMedia({ ...full, screenshot_urls: ['a', 'b'] }), true);
  assert.equal(gameNeedsMedia({ ...full, platform_ids: [] }), true);
  assert.equal(gameNeedsMedia({ ...full, genres: null, custom_club_id: 'club' }), false);
});
