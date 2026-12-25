import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { normalizedSql } from '@clube-do-jogo/domain/search';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9601);
const db = connect();
const { as, asRoot, asService, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const CUSTOM = w.id(250);
const CLUB_NAME = 'Clube Fase 2';
const REVIEW = 'Uma resenha pública com texto suficiente para aparecer em destaque.';

interface Person { id: string; name: string; i_follow: boolean; is_self: boolean; favorites: Array<{ game_id: string }> }
interface ListCard { id: string; user: { id: string; name: string }; list: { title: string; item_count: number; covers: Array<{ game_id: string }> } }
interface LogCard { id: string; user: { id: string }; game: { id: string }; log: { review: string | null; spoiler: boolean; visibility: string } }
interface Page<T> { items: T[]; has_more: boolean }
interface Home { posts: Array<{ title: string }>; trending: Trend[]; reviews: LogCard[]; lists: ListCard[]; people: Person[] }
interface Trend { people: number | null; game: { id: string } }
interface Friends { friends: number; playing: Array<{ user: { id: string }; game: { id: string } }>; activity: LogCard[]; lists: ListCard[] }

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo secreto do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query("UPDATE public.games SET genres = '{role-playing video game}', platforms = '{PlayStation 5,Microsoft Windows}', release_year = 2020 WHERE id = $1", [G0]);
  await db.query("UPDATE public.games SET genres = '{puzzle}', platforms = '{Nintendo Switch}', release_year = 1998 WHERE id = $1", [G1]);
  await db.query("UPDATE public.profiles SET name = 'João Avilés' WHERE id = $1", [w.U.C]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const log = async (game: string, visibility: string, extra: { rating?: number; review?: string; status_after?: string; spoiler?: boolean } = {}) =>
  (await rows<{ id: string }>(
    'INSERT INTO game_logs(game_id, visibility, rating, review, status_after, spoiler) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [game, visibility, extra.rating ?? null, extra.review ?? null, extra.status_after ?? null, extra.spoiler ?? false]))[0].id;
async function list(title: string, visibility: string, games: string[]) {
  const [{ id }] = await rows<{ id: string }>('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [title, visibility]);
  for (const [index, game] of games.entries()) await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, $3)', [id, game, index + 1]);
  return id;
}
const signIn = async (key: UserKey) => {
  await as(key);
  await resetLimits();
};

async function scene() {
  await signIn('C');
  const logs = {
    public: await log(G0, 'public', { rating: 9, review: REVIEW, status_after: 'playing', spoiler: true }),
    followers: await log(G1, 'followers', { rating: 6, review: `${REVIEW} Só para seguidores.`, status_after: 'playing' }),
    private: await log(G2, 'private', { rating: 2, review: `${REVIEW} Segredo.` }),
    custom: await log(CUSTOM, 'public', { rating: 4, review: `${REVIEW} Do clube.` }),
  };
  const lists = {
    public: await list('RPGs do coração', 'public', [G0, G1, G2, CUSTOM]),
    followers: await list('RPGs de seguidores', 'followers', [G0, G1, G2]),
    private: await list('RPGs privados', 'private', [G0, G1, G2]),
    club: await list('RPGs só do clube', 'public', [CUSTOM]),
  };
  await db.query('INSERT INTO favorite_games(user_id, game_id, position, hidden) VALUES ($1, $2, 1, false), ($1, $3, NULL, true), ($1, $4, NULL, false), ($1, $5, NULL, false)',
    [w.U.C, G3, G1, G0, CUSTOM]);
  await signIn('H');
  await call('follow_user($1)', [w.U.C]);
  await db.query('INSERT INTO game_statuses(game_id, status) VALUES ($1, $2)', [G3, 'playing']);
  return { logs, lists };
}
const block = async (by: UserKey, target: UserKey) => {
  await asRoot();
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U[by], w.U[target]]);
};
const mine = <T extends { id: string }>(items: T[], known: Record<string, string>) =>
  Object.entries(known).filter(([, id]) => items.some((item) => item.id === id)).map(([key]) => key).sort();
const people = async (search: string | null, sort = 'active') => (await call<Page<Person>>('search_people($1, $2)', [search, sort])).items;
const lists = async (search: string | null) => (await call<Page<ListCard>>('search_lists($1)', [search])).items;
const home = () => call<Home>('explore_home()');
const friends = () => call<Friends>('explore_friends()');
const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

step('public lists: the same public ones for everybody, never a private, followers-only or club-only list', async () => {
  const known = (await scene()).lists;
  for (const reader of [null, 'F', 'H', 'D', 'C'] as const) {
    await as(reader);
    assert.deepEqual(mine(await lists('rpgs'), known), ['public'], reader ?? 'signed out');
    assert.deepEqual(mine(await lists(null), known), ['public'], `${reader ?? 'signed out'}, browsing`);
    assert.deepEqual(mine((await home()).lists, known), ['public'], `${reader ?? 'signed out'}, home`);
    const [card] = await lists('RPGS CORACAO');
    assert.equal(card.list.item_count, 3, 'the club game is not counted');
    assert.deepEqual(card.list.covers.map((cover) => cover.game_id), [G0, G1, G2], 'nor shown');
    assert.deepEqual([card.user.id, card.user.name], [w.U.C, 'João Avilés']);
  }
});

step('lists are found by owner without accents, and filtered by genre, year and console on the same game', async () => {
  const { lists: known } = await scene();
  await as(null);
  const find = async (sql: string, params: unknown[]) => mine((await call<Page<ListCard>>(sql, params)).items, known);
  assert.deepEqual(await find('search_lists($1)', ['joao avi']), ['public']);
  assert.deepEqual(await find('search_lists($1)', ['%']), [], 'a symbol is not a wildcard');
  assert.deepEqual(await find('search_lists(genre_patterns => $1)', [['%role-playing%', '%rpg%']]), ['public']);
  assert.deepEqual(await find('search_lists(platform_patterns => $1)', [['playstation 5']]), ['public']);
  assert.deepEqual(await find('search_lists(platform_patterns => $1)', [['Dreamcast']]), []);
  assert.deepEqual(await find('search_lists(year_from => 1995, year_to => 1999)', []), ['public']);
  assert.deepEqual(await find('search_lists(genre_patterns => $1, year_from => 1995, year_to => 1999)', [['%rpg%', '%role-playing%']]), [], 'one game must match everything');
  assert.match((await failure("search_lists(sort => 'x')")) || '', /Invalid sort/);
});

step('lists and people come in pages', async () => {
  await scene();
  await signIn('D');
  for (const title of ['Um', 'Dois', 'Três']) await list(`Página ${title}`, 'public', [G0]);
  await as(null);
  const seen: string[] = [];
  for (const offset of [0, 2]) {
    const page = await call<Page<ListCard>>('search_lists($1, page_offset => $2, page_size => 2)', ['pagina', offset]);
    seen.push(...ids(page.items));
    assert.equal(page.has_more, offset === 0);
  }
  assert.equal(new Set(seen).size, 3);
  const first = await call<Page<Person>>('search_people(page_size => 1)');
  assert.deepEqual([first.items.length, first.has_more], [1, true]);
});

step('people: whoever published something is found; the rest only by someone they already relate to', async () => {
  await scene();
  for (const reader of [null, 'F'] as const) {
    await as(reader);
    const [person, ...rest] = await people('joao');
    assert.deepEqual([person.id, rest.length, person.i_follow], [w.U.C, 0, false], reader ?? 'signed out');
    assert.deepEqual(person.favorites.map((game) => game.game_id), [G3, G0], 'no hidden favorite and no club game');
    assert.ok(!ids(await people(null)).includes(w.U.B), 'an account that published nothing is not listed');
    assert.deepEqual(ids(await people('pessoa b')), [], 'nor found by name');
    assert.ok(!ids((await home()).people).includes(w.U.B));
  }
  await as('D');
  assert.deepEqual(ids(await people('pessoa b')), [w.U.B], 'a clubmate finds them');
  assert.ok(ids((await home()).people).includes(w.U.B), 'and is invited to follow them');
  for (const gone of ['e', 'g'] as const) assert.deepEqual(ids(await people(`pessoa ${gone}`)), [], 'banned and former members are not clubmates');
  await as('C');
  assert.deepEqual(ids(await people('pessoa h')), [w.U.H], 'a person finds their followers');
  await as('H');
  assert.equal((await people('joao'))[0].i_follow, true);
  assert.ok(!ids(await people(null, 'suggested')).includes(w.U.C), 'someone already followed is not suggested');
  assert.ok(!ids(await people(null)).includes(w.U.H), 'browsing leaves me out');
});

step('an unpublished profile leaks through nothing: followers-only, private and club-only rows do not list the person', async () => {
  await signIn('B');
  await log(G0, 'followers', { rating: 5, review: REVIEW });
  await log(G1, 'private', { rating: 5, review: REVIEW });
  await log(CUSTOM, 'public', { rating: 5, review: REVIEW });
  await list('Só do clube', 'public', [CUSTOM]);
  await list('Vazia', 'public', []);
  for (const reader of [null, 'F', 'H'] as const) {
    await as(reader);
    const everything = JSON.stringify([await people(null), await people('pessoa b'), await lists(null), await home()]);
    assert.ok(!everything.includes(w.U.B), reader ?? 'signed out');
  }
});

step('a block hides each side from the other, everywhere', async () => {
  for (const [by, target] of [['C', 'D'], ['D', 'C']] as const) {
    await db.query('SAVEPOINT side');
    await scene();
    await signIn('D');
    await log(G0, 'public', { rating: 7, review: REVIEW });
    await list('RPGs do D', 'public', [G0, G1, G2]);
    await block(by, target);
    for (const [reader, hidden] of [['C', 'D'], ['D', 'C']] as const) {
      await as(reader);
      const everything = JSON.stringify([await people(null), await people(hidden === 'C' ? 'joao' : 'pessoa d'), await people(null, 'suggested'),
        await lists(null), await home(), await friends()]);
      assert.ok(!everything.includes(w.U[hidden]), `${by} blocked ${target}: ${reader} sees nothing of ${hidden}`);
    }
    await db.query('ROLLBACK TO SAVEPOINT side');
  }
});

step('reviews on the home are public, long enough, flagged when they have spoilers and never about a club game', async () => {
  const known = (await scene()).logs;
  for (const reader of [null, 'F', 'H', 'D'] as const) {
    await as(reader);
    const { reviews } = await home();
    assert.deepEqual(mine(reviews, known), ['public'], reader ?? 'signed out');
    assert.equal(reviews.find((item) => item.id === known.public)?.log.spoiler, true);
  }
});

step('trending is the list saved by the daily job, the same for every reader, with only catalog games', async () => {
  await scene();
  await asService();
  await call('save_trending_games($1::jsonb)', [JSON.stringify([{ game_id: G2, people: 4 }, { game_id: CUSTOM, people: 3 }, { game_id: G0, people: null }])]);
  for (const reader of [null, 'F', 'A', 'D'] as const) {
    await as(reader);
    const trending = (await home()).trending.map((item) => `${w.GAMES.indexOf(item.game.id)}:${item.people}`);
    assert.deepEqual(trending, ['2:4', '0:null'], `${reader ?? 'signed out'}`);
  }
});

step('friends: followers-only rows need a follow, libraries need a shared club', async () => {
  const { logs, lists: known } = await scene();
  await as('H');
  let page = await friends();
  assert.deepEqual([page.friends, mine(page.activity, logs), mine(page.lists, known)], [1, ['followers', 'public'], ['followers', 'public']]);
  assert.deepEqual(page.playing.map((item) => [item.user.id, item.game.id]).sort(), [[w.U.C, G0], [w.U.C, G1]].sort(), 'from the records');
  await as('D');
  page = await friends();
  assert.deepEqual([page.friends, mine(page.activity, logs), mine(page.lists, known)], [3, ['public'], ['public']], 'a clubmate who does not follow reads only the public ones');
  assert.deepEqual(page.playing.map((item) => item.game.id), [G0]);
  await asRoot();
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U.C]);
  await db.query("UPDATE game_statuses SET status = 'finished' WHERE user_id = $1 AND game_id = $2", [w.U.C, G0]);
  await as('D');
  assert.deepEqual((await friends()).playing.map((item) => item.game.id), [G0], 'the feed is kept for five minutes per member');
  await asRoot();
  await db.query("UPDATE private.explore_cache SET computed_at = now() - interval '6 minutes'");
  await as('D');
  assert.deepEqual((await friends()).playing.map((item) => item.game.id), [G1], 'an open library wins over the records');
  await as('F');
  assert.deepEqual(await friends(), { friends: 0, playing: [], activity: [], lists: [] });
  await as(null);
  assert.match((await failure('explore_friends()')) || '', /permission denied/);
});

step('no answer names a club, its game or its members to outsiders', async () => {
  await scene();
  for (const reader of [null, 'F', 'H'] as const) {
    await as(reader);
    const everything = JSON.stringify([await people(null), await lists(null), await home(), await call('trending_games()'), reader && (await friends())]);
    for (const secret of [CLUB_NAME, w.CLUB, CUSTOM, 'Jogo secreto', '@phase2.test', w.U.A, w.U.B, w.U.D])
      assert.ok(!everything.includes(secret), `${reader ?? 'signed out'} reads ${secret}`);
  }
  await as(null);
  for (const fn of ['friend_ids()', 'custom_game_history(null, null)']) assert.match((await failure(`private.${fn}`)) || '', /permission denied/, fn);
});

step('an account waiting for its second factor gets an error, not data', async () => {
  await scene();
  await as('D');
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: w.U.D, role: 'authenticated', session_id: w.id(999), aal: 'aal1' })]);
  for (const fn of ['search_people()', 'search_lists()', 'trending_games()', 'explore_home()', 'explore_friends()'])
    assert.match((await failure(fn)) || '', /Authentication required/, fn);
});

step('staff posts: everybody reads what is published, only an admin writes', async () => {
  await asRoot();
  await db.query("INSERT INTO user_roles(user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [w.U.A]);
  await as('A');
  await db.query("INSERT INTO staff_posts(title, published_at) VALUES ('No ar', now()), ('Agendado', now() + interval '1 day'), ('Rascunho', NULL)");
  assert.equal((await rows('SELECT 1 FROM staff_posts')).length, 3);
  assert.deepEqual((await home()).posts.map((post) => post.title), ['No ar'], 'the home is the same for an admin');
  assert.match((await attempt("INSERT INTO staff_posts(title, link) VALUES ('x', 'javascript:alert(1)')")).error?.message || '', /staff_posts_link_valid/);
  assert.match((await attempt("INSERT INTO staff_posts(title, link) VALUES ('x', '//outro.site')")).error?.message || '', /staff_posts_link_valid/);
  for (const reader of [null, 'B'] as const) {
    await as(reader);
    assert.deepEqual((await rows<{ title: string }>('SELECT title FROM staff_posts')).map((post) => post.title), ['No ar']);
    assert.ok((await attempt("INSERT INTO staff_posts(title) VALUES ('x')")).error, 'write refused');
    assert.deepEqual((await attempt("UPDATE staff_posts SET title = 'x' RETURNING 1")).rows, []);
  }
});

step('search_key is the same normalisation the catalog search uses', async () => {
  const samples = ['Pokémon: Édition', 'Ação & Aventura!', 'ŁÓDŹ  ñandú', '', '%_'];
  assert.deepEqual(
    (await rows<{ key: string }>('SELECT private.search_key(s) AS key FROM unnest($1::text[]) WITH ORDINALITY t(s, n) ORDER BY n', [samples])).map((row) => row.key),
    (await rows<{ key: string }>(`SELECT ${normalizedSql('s')} AS key FROM unnest($1::text[]) WITH ORDINALITY t(s, n) ORDER BY n`, [samples])).map((row) => row.key));
});

step('home shares one cached community section, then drops authors each reader blocked or cannot see', async () => {
  const { logs } = await scene();
  await as('D');
  assert.deepEqual(mine((await home()).reviews, logs), ['public']);
  await asRoot();
  assert.equal((await rows('SELECT 1 FROM private.explore_cache WHERE cache_key = $1', ['home-shared'])).length, 1);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.F, w.U.C]);
  await as('F');
  assert.deepEqual(mine((await home()).reviews, logs), [], 'a block hides the author from the shared section at once');
  await as('D');
  assert.deepEqual(mine((await home()).reviews, logs), ['public'], 'other readers still see it');
  await asRoot();
  await db.query("UPDATE account_preferences SET profile_locked = true WHERE user_id = $1", [w.U.C]);
  await db.query("UPDATE private.explore_cache SET computed_at = now() - interval '6 minutes'");
  await as('D');
  assert.deepEqual(mine((await home()).reviews, logs), [], 'a locked profile leaves the shared section when it is rebuilt');
});
