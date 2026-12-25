import assert from 'node:assert/strict';
import test from 'node:test';
import {
  averageRatingNote,
  avatarUrlProblem,
  bioTooLong,
  blockQuestion,
  blockResultLabel,
  genresHint,
  hiddenPeopleNote,
  parseAudience,
  peopleEmptyTitle,
  previewAudience,
  previewLibraryNote,
  PROFILE_AVATAR_URL_MAX,
  profileClosed,
  profileDisplayName,
  profileShareTitle,
  recordTitle,
  moveLabel,
  pickGameLabel,
  registroCount,
  reportIntro,
  reportTitle,
  sectionsAudience,
  showMoreLabel,
  collapsedTiles,
  SHOW_LESS,
  TILES_SHOWN,
  latestPerGame,
  PROFILE_RECENT,
  profileDiaryNumbers,
  profileDiarySummary,
  profileHighlights,
  profileNumbers,
  profileSections,
  profileShelves,
  profileSubPath,
  profileTotals,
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

test('the totals beside the followers leave out what the person does not have', () => {
  assert.deepEqual(profileTotals({ finished: 0 }, null), []);
  assert.deepEqual(profileTotals({ finished: 1 }, null), [{ key: 'finished', value: '1', label: 'finalizado' }]);
  assert.deepEqual(profileTotals({ finished: 1200 }, '4,8'), [
    { key: 'finished', value: '1.200', label: 'finalizados' },
    { key: 'average', value: '4,8', label: 'média' },
  ]);
});

test('a game being played goes to its own shelf by its latest entry and never repeats in the recent one', () => {
  const entry = (id: string, status_after: 'playing' | 'finished' | null) => ({ game: { id }, status_after });
  const shelves = profileShelves([entry('a', 'playing'), entry('b', 'finished'), entry('b', 'playing'), entry('c', null), entry('a', 'finished')]);
  assert.deepEqual(shelves.playing.map(item => item.game.id), ['a']);
  assert.deepEqual(shelves.recent.map(item => item.game.id), ['b', 'c']);
  assert.deepEqual(profileShelves([]), { playing: [], recent: [] });
  assert.equal(profileShelves(Array.from({ length: 14 }, (_, index) => entry(String(index), 'finished'))).recent.length, 10);
});

test('finished games stand out only when there are some', () => {
  assert.deepEqual(profileHighlights({ finished: 0, average_rating: null }), { finished: null, averageStars: null });
  assert.deepEqual(profileHighlights({ finished: 1, average_rating: 8.4 }), { finished: { value: '1', label: 'jogo finalizado' }, averageStars: '4,2' });
  assert.equal(profileHighlights({ finished: 1200, average_rating: 7 }).finished?.value, '1.200');
});

test('the diary summary leaves zeros out and agrees in number', () => {
  assert.equal(profileDiarySummary({ games_this_year: 0, finished: 0, reviews: 0 }, 2026), '');
  assert.equal(profileDiarySummary({ games_this_year: 7, finished: 1, reviews: 0 }, 2026), '7 jogos em 2026 · 1 finalizado');
  assert.equal(profileDiarySummary({ games_this_year: 1, finished: 6, reviews: 2 }, 2026), '1 jogo em 2026 · 6 finalizados · 2 análises');
});

test('diary numbers pair each count with its label and leave zeros out', () => {
  assert.deepEqual(profileDiaryNumbers({ games_this_year: 7, finished: 1, reviews: 0 }, 2026), [
    { key: 'games_this_year', value: '7', label: 'jogos em 2026' },
    { key: 'finished', value: '1', label: 'finalizado' },
  ]);
});

const entry = (id: string, gameId: string, review: string | null = null) => ({ id, game: { id: gameId }, review });

test('profile sub-pages are addressed by the encoded profile id', () => {
  assert.equal(profileSubPath({ id: 'ana souza' }, 'resenhas'), '/perfil/ana%20souza/resenhas');
  assert.equal(profileSubPath({ id: 'ana souza', slug: 'ana-souza' }, 'resenhas'), '/perfil/ana-souza/resenhas');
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

test('profile tiles (genres, consoles) show five collapsed and offer "Ver menos" once expanded', () => {
  assert.equal(TILES_SHOWN, 5);
  assert.deepEqual(collapsedTiles(3, false), { count: 3, toggle: null });
  assert.deepEqual(collapsedTiles(6, false), { count: 6, toggle: null }, 'one hidden tile is shown instead of a +1 tile');
  assert.deepEqual(collapsedTiles(6, true), { count: 6, toggle: null });
  assert.deepEqual(collapsedTiles(8, false), { count: 5, toggle: { kind: 'more', rest: 3 } });
  assert.deepEqual(collapsedTiles(8, true), { count: 8, toggle: { kind: 'less' } });
  assert.equal(SHOW_LESS, 'Ver menos');
});

test('profile copy keeps the web wording', () => {
  assert.equal(profileShareTitle('Ana'), 'Ana no Clube do Jogo');
  assert.equal(blockQuestion('Ana'), 'Bloquear Ana?');
  assert.equal(blockResultLabel('Ana', true), 'Ana bloqueado para você');
  assert.equal(blockResultLabel('Ana', false), 'Ana desbloqueado');
  assert.equal(reportTitle('Ana'), 'Denunciar Ana');
  assert.equal(reportIntro(['Clube A']), 'Só os administradores de Clube A leem o que você enviar.');
  assert.equal(reportIntro(['Clube A', 'Clube B']), 'Só os administradores do clube escolhido leem o que você enviar.');
  assert.equal(recordTitle('Ana'), 'Registro de Ana');
  assert.equal(recordTitle(null), 'Registro');
  assert.equal(averageRatingNote('4,2'), '4,2 de média');
  assert.equal(showMoreLabel(3), 'Mostrar mais 3');
  assert.equal(genresHint(8), 'Escolha até 8. Eles aparecem no seu perfil.');
  assert.equal(bioTooLong(), 'Encurte para até 50 caracteres.');
});

test('people pages say who follows whom, and count the people the viewer cannot see', () => {
  assert.equal(peopleEmptyTitle('followers', true, 'Ana'), 'Ninguém segue você ainda');
  assert.equal(peopleEmptyTitle('followers', false, 'Ana'), 'Ninguém segue Ana ainda');
  assert.equal(peopleEmptyTitle('following', true, 'Ana'), 'Você ainda não segue ninguém');
  assert.equal(peopleEmptyTitle('following', false, 'Ana'), 'Ana ainda não segue ninguém');
  assert.equal(hiddenPeopleNote(1, true), 'E mais 1 pessoa cujo perfil você não vê.');
  assert.equal(hiddenPeopleNote(4, false), 'São 4 pessoas cujos perfis você não vê.');
});

test('avatar links must be https and short, and an empty link is fine', () => {
  assert.equal(avatarUrlProblem(''), '');
  assert.equal(avatarUrlProblem('https://example.com/a.png'), '');
  assert.equal(avatarUrlProblem('http://example.com/a.png'), 'Use um link de imagem que comece com https://.');
  assert.equal(avatarUrlProblem('https://exa mple.com/a.png'), 'Use um link de imagem que comece com https://.');
  assert.equal(avatarUrlProblem('não é link'), 'Use um link de imagem que comece com https://.');
  assert.equal(avatarUrlProblem(`https://example.com/${'a'.repeat(PROFILE_AVATAR_URL_MAX)}`), 'Esse link de imagem é longo demais.');
});

test('a blank name shows the member fallback', () => {
  assert.equal(profileDisplayName('  Ana '), 'Ana');
  assert.equal(profileDisplayName('   '), 'Membro do clube');
  assert.equal(profileDisplayName(null), 'Membro do clube');
});

test('the visitor preview reads its audience from the URL and falls back to anyone', () => {
  assert.deepEqual(parseAudience('seguidor'), { follower: true });
  assert.deepEqual(parseAudience('publico'), { follower: false });
  assert.deepEqual(parseAudience(null), { follower: false });
  assert.deepEqual(parseAudience('admin'), { follower: false });
  assert.equal(previewAudience({ follower: true }).label, 'Um seguidor');
  assert.equal(previewLibraryNote({ library_visibility: 'private', profile_locked: true }), 'Seus status e consoles não aparecem para ninguém.');
  assert.equal(previewLibraryNote({ library_visibility: 'club_members', profile_locked: true }), 'Seus status e consoles aparecem só para seguidores que estão nos seus clubes.');
  assert.equal(previewLibraryNote({ library_visibility: 'club_members', profile_locked: false }), 'Seus status e consoles aparecem só para quem está nos seus clubes.');
});

test('own profile sections show what a follower sees; a preview shows its audience', () => {
  assert.deepEqual(sectionsAudience(true, null), { follower: true });
  assert.equal(sectionsAudience(false, null), null);
  assert.deepEqual(sectionsAudience(true, { follower: false }), { follower: false });
});

test('a profile is closed when the server says so, or in a preview of a locked profile as a non-follower', () => {
  assert.equal(profileClosed({ can_view: false }, null), true);
  assert.equal(profileClosed({ can_view: true, profile_locked: true }, null), false);
  assert.equal(profileClosed(undefined, null), false);
  assert.equal(profileClosed({ profile_locked: true, can_view: true }, { follower: false }), true);
  assert.equal(profileClosed({ profile_locked: true, can_view: true }, { follower: true }), false);
  assert.equal(profileClosed({ profile_locked: false }, { follower: false }), false);
});

test('month headers count registros in the singular and plural', () => {
  assert.equal(registroCount(1), '1 registro');
  assert.equal(registroCount(3), '3 registros');
});

test('favorite editor rows name the game they act on', () => {
  assert.equal(moveLabel('Hades'), 'Mover Hades');
  assert.equal(pickGameLabel('Hades', false), 'Adicionar Hades');
  assert.equal(pickGameLabel('Hades', true), 'Remover Hades');
});
