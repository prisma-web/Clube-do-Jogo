import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { slugify } from '../../packages/domain/src/links';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9804);
const db = connect();
const { as, asService, asRoot, attempt, call, rows, step } = helpers(db, w);
const LIST = (n: number) => w.id(500 + n);
const CATALOG = (n: number) => w.id(600 + n);
const migration = readFileSync(new URL('../../supabase/migrations/20261224120000_readable_links.sql', import.meta.url), 'utf8');
const backfill = /DO \$\$[\s\S]*?END \$\$;/.exec(migration)?.[0] ?? '';

type Target = { id: string; slug: string | null } | null;
const resolve = (kind: string, segment: string) => call<Target>('resolve_link($1, $2)', [kind, segment]);
const slugOf = async (table: string, id: string) => {
  await asRoot();
  return (await rows<{ slug: string | null }>(`SELECT slug FROM ${table} WHERE id = $1`, [id]))[0]?.slug ?? null;
};
const history = async (target: string) => {
  await asRoot();
  return (await rows<{ kind: string; slug: string }>('SELECT kind, slug FROM link_slug_history WHERE target_id = $1 ORDER BY slug', [target])).map(({ kind, slug }) => `${kind}:${slug}`);
};
const rename = async (id: string, name: string) => {
  await asRoot();
  await db.query('UPDATE profiles SET name = $2 WHERE id = $1', [id, name]);
};
async function list(n: number, owner: string, title: string, visibility = 'public', created = `2026-01-0${n}`) {
  await asRoot();
  await db.query('INSERT INTO game_lists(id, owner_id, title, visibility, created_at) VALUES ($1, $2, $3, $4, $5)', [LIST(n), owner, title, visibility, created]);
  return LIST(n);
}

before(async () => {
  await setup(db, w);
  assert.ok(backfill.includes('clube.link_slug_backfill'), 'the test runs the migration backfill');
});
after(() => teardown(db));

step('the database slug rule matches the one the apps use', async () => {
  const titles = [
    'Hades II', 'Pokémon HeartGold Version', 'Pokémon: Edição Ouro', "Assassin's Creed IV: Black Flag", 'Baldur’s Gate 3',
    'Ratchet & Clank: Rift Apart', 'NieR:Automata', 'ドラゴンクエスト', 'Ведьмак', 'Lia M. Torres', '  ...Ôrbita — São João!  ',
    'Os RPGs que mudaram a minha vida quando eu tinha doze anos e jogava no PlayStation da casa da minha avó',
    'a'.repeat(80), `${'b'.repeat(59)} cd`, 'Ærø Ståle ŒUVRE', 'İstanbul', 'Ōkami HD',
  ];
  for (const title of titles) assert.equal(await call<string>('link_slugify($1)', [title]), slugify(title), title);
});

step('the migration backfill gives the earliest profile the clean slug and keeps updated_at', async () => {
  await asRoot();
  await db.query("UPDATE profiles SET name = 'Lia Torres', created_at = $2 WHERE id = $1", [w.U.B, '2026-02-01']);
  await db.query("UPDATE profiles SET name = 'Lia  Torres!', created_at = $2 WHERE id = $1", [w.U.A, '2026-03-01']);
  await db.query("UPDATE profiles SET name = 'lia torres', created_at = $2 WHERE id = $1", [w.U.C, '2026-01-01']);
  await db.query("UPDATE profiles SET name = 'Ведьмак' WHERE id = $1", [w.U.D]);
  await db.query('DELETE FROM link_slug_history');
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE profiles SET slug = NULL, updated_at = '2001-01-01'");
  await db.query('SET LOCAL session_replication_role = origin');
  await db.query(backfill);
  assert.equal(await slugOf('profiles', w.U.C), 'lia-torres');
  assert.equal(await slugOf('profiles', w.U.B), 'lia-torres-2');
  assert.equal(await slugOf('profiles', w.U.A), 'lia-torres-3');
  assert.equal(await slugOf('profiles', w.U.D), `perfil-${w.U.D.replace(/-/g, '').slice(0, 8)}`);
  assert.deepEqual(await rows("SELECT DISTINCT updated_at::date::text AS day FROM profiles WHERE id = ANY($1)", [Object.values(w.U)]), [{ day: '2001-01-01' }]);
  assert.deepEqual(await history(w.U.A), [], 'a first slug leaves no history');
});

step('a rename keeps the old slug resolving, and nobody else can take it while it points somewhere', async () => {
  await rename(w.U.E, 'Bia Lima');
  assert.equal(await slugOf('profiles', w.U.E), 'bia-lima');
  await rename(w.U.E, 'Beatriz Lima');
  assert.equal(await slugOf('profiles', w.U.E), 'beatriz-lima');
  assert.deepEqual(await history(w.U.E), ['perfil:bia-lima']);
  await as('A');
  assert.deepEqual(await resolve('perfil', 'bia-lima'), { id: w.U.E, slug: 'beatriz-lima' });
  assert.deepEqual(await resolve('perfil', 'beatriz-lima'), { id: w.U.E, slug: 'beatriz-lima' });
  assert.deepEqual(await resolve('perfil', w.U.E.toUpperCase()), { id: w.U.E, slug: 'beatriz-lima' }, 'old UUID links still resolve');
  await rename(w.U.F, 'Bia Lima');
  assert.equal(await slugOf('profiles', w.U.F), 'bia-lima-2', 'the retired slug stays with its first owner');
  await rename(w.U.E, 'Bia  Lima');
  assert.equal(await slugOf('profiles', w.U.E), 'bia-lima', 'its owner gets it back');
  assert.deepEqual(await history(w.U.E), ['perfil:beatriz-lima']);
  await rename(w.U.E, 'BIA LIMA');
  assert.equal(await slugOf('profiles', w.U.E), 'bia-lima', 'a name with the same slug changes nothing');
});

step('members cannot set their own slug, and a deleted account leaves no slug or history', async () => {
  await rename(w.U.G, 'Gabi');
  await rename(w.U.G, 'Gabriela');
  await as('G');
  assert.equal((await attempt("UPDATE profiles SET slug = 'admin' WHERE id = $1", [w.U.G])).error?.code, '42501');
  assert.equal(await slugOf('profiles', w.U.G), 'gabriela');
  await asRoot();
  await db.query("SELECT set_config('clube.account_deletion', 'on', true)");
  await db.query("UPDATE profiles SET name = 'Conta excluída' WHERE id = $1", [w.U.G]);
  await db.query("SELECT set_config('clube.account_deletion', '', true)");
  assert.equal(await slugOf('profiles', w.U.G), null);
  assert.deepEqual(await history(w.U.G), []);
  await as(null);
  assert.equal(await resolve('perfil', 'gabi'), null);
  await rename(w.U.H, 'Gabi');
  assert.equal(await slugOf('profiles', w.U.H), 'gabi', 'the slugs of a deleted account are free again');
});

step('lists number their duplicates and resolve only where the list itself is visible', async () => {
  const shared = await list(1, w.U.A, 'RPGs que mudaram minha vida');
  const secret = await list(2, w.U.B, 'RPGs que mudaram minha vida!', 'private');
  assert.equal(await slugOf('game_lists', shared), 'rpgs-que-mudaram-minha-vida');
  assert.equal(await slugOf('game_lists', secret), 'rpgs-que-mudaram-minha-vida-2');
  await as(null);
  assert.deepEqual(await resolve('lista', 'rpgs-que-mudaram-minha-vida'), { id: shared, slug: 'rpgs-que-mudaram-minha-vida' });
  assert.equal(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), null, 'visitors do not find a private list');
  await asService();
  assert.equal(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), null, 'nor does the visitor reader the site uses');
  assert.equal(await resolve('lista', secret), null, 'nor by its UUID');
  await as('C');
  assert.equal(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), null, 'another member does not either');
  await as('B');
  assert.deepEqual(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), { id: secret, slug: 'rpgs-que-mudaram-minha-vida-2' });
  await db.query("UPDATE game_lists SET title = 'Meus RPGs' WHERE id = $1", [secret]);
  assert.deepEqual(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), { id: secret, slug: 'meus-rpgs' }, 'the owner follows the old slug');
  await as('C');
  assert.equal(await resolve('lista', 'rpgs-que-mudaram-minha-vida-2'), null, 'history does not reveal a private list');
  await asRoot();
  await db.query('DELETE FROM game_lists WHERE id = $1', [secret]);
  assert.deepEqual(await history(secret), [], 'deleting a list frees its slugs');
});

step('custom club games get a slug in their own namespace, seen only by the club', async () => {
  await asRoot();
  await db.query("SELECT set_config('clube.custom_game_write', 'on', true)");
  await db.query('INSERT INTO games(id, title, custom_club_id) VALUES ($1, $2, $3)', [CATALOG(1), 'Hades II', w.CLUB]);
  await db.query('INSERT INTO games(id, title) VALUES ($1, $2)', [CATALOG(2), 'Hades II']);
  const club = (await rows<{ slug: string }>('SELECT slug FROM clubs WHERE id = $1', [w.CLUB]))[0].slug;
  assert.equal(await slugOf('games', CATALOG(1)), `hades-ii--${club}`);
  assert.equal(await slugOf('games', CATALOG(2)), null, 'catalog games take their slug from the catalog');
  await as('C');
  assert.deepEqual(await resolve('jogo', `hades-ii--${club}`), { id: CATALOG(1), slug: `hades-ii--${club}` });
  await as('H');
  assert.equal(await resolve('jogo', `hades-ii--${club}`), null);
  await as(null);
  assert.equal(await resolve('jogo', `hades-ii--${club}`), null);
  assert.deepEqual(await resolve('jogo', CATALOG(2)), { id: CATALOG(2), slug: null });
  await asService();
  await db.query("UPDATE games SET slug = 'hades-ii' WHERE id = $1", [CATALOG(2)]);
  await as(null);
  assert.deepEqual(await resolve('jogo', 'hades-ii'), { id: CATALOG(2), slug: 'hades-ii' });
  assert.equal(await resolve('jogo', '../hades-ii'), null);
});

step('the public profile carries the slug only when the profile can be seen', async () => {
  await rename(w.U.A, 'Lia Torres');
  await as(null);
  const profile = await call<{ slug: string | null }>('public_profile($1)', [w.U.A]);
  assert.equal(profile.slug, await slugOf('profiles', w.U.A));
});

step('catalog games: the earliest (then the older release) gets the clean slug, then the year, then a number; renames keep history', async () => {
  await asRoot();
  const titles: Array<[number, string, number | null, string]> = [
    [3, 'Resident Evil 4', 2023, '2026-03-01'],
    [1, 'Resident Evil 4', 2005, '2026-01-01'],
    [2, 'Resident Evil 4', 2023, '2026-02-01'],
    [4, 'ドラゴンクエスト', 1986, '2026-04-01'],
    [5, 'Pokémon HeartGold Version', 2009, '2026-05-01'],
    [7, 'The Legend of Zelda: Ocarina of Time', 2026, '2026-06-01'],
    [8, 'The Legend of Zelda: Ocarina of Time', 1998, '2026-06-01'],
  ];
  for (const [n, title, , created] of titles)
    await db.query('INSERT INTO cgdb.catalog_index(id, title, created_at) VALUES ($1, $2, $3)', [CATALOG(10 + n), title, created]);
  await db.query('SET LOCAL session_replication_role = replica');
  for (const [n, title, year] of titles)
    await db.query('INSERT INTO cgdb.published_games(id, payload) VALUES ($1, $2)', [CATALOG(10 + n), { id: CATALOG(10 + n), title, release_year: year }]);
  await db.query('SET LOCAL session_replication_role = origin');
  const cgdb = readFileSync(new URL('../../infra/catalog-db/neon/004_game_slugs.sql', import.meta.url), 'utf8');
  await db.query(/DO \$\$[\s\S]*?END \$\$;/.exec(cgdb)?.[0] ?? '');
  const slugs = async () => Object.fromEntries((await rows<{ id: string; slug: string }>('SELECT id, slug FROM cgdb.published_games WHERE id = ANY($1)', [titles.map(([n]) => CATALOG(10 + n))])).map(({ id, slug }) => [id, slug]));
  assert.deepEqual(await slugs(), {
    [CATALOG(11)]: 'resident-evil-4',
    [CATALOG(12)]: 'resident-evil-4-2023',
    [CATALOG(13)]: 'resident-evil-4-2',
    [CATALOG(14)]: `jogo-${CATALOG(14).replace(/-/g, '').slice(0, 8)}`,
    [CATALOG(15)]: 'pokemon-heartgold-version',
    [CATALOG(17)]: 'the-legend-of-zelda-ocarina-of-time-2026',
    [CATALOG(18)]: 'the-legend-of-zelda-ocarina-of-time',
  });
  await db.query("UPDATE cgdb.published_games SET payload = payload || '{\"title\": \"Pokémon HeartGold\"}' WHERE id = $1", [CATALOG(15)]);
  assert.equal((await slugs())[CATALOG(15)], 'pokemon-heartgold');
  assert.deepEqual(await rows('SELECT slug, game_id FROM cgdb.game_slug_history WHERE game_id = $1', [CATALOG(15)]), [{ slug: 'pokemon-heartgold-version', game_id: CATALOG(15) }]);
  await db.query('INSERT INTO cgdb.catalog_index(id, title) VALUES ($1, $2)', [CATALOG(16), 'Pokémon HeartGold Version']);
  await db.query('INSERT INTO cgdb.published_games(id, payload) VALUES ($1, $2)', [CATALOG(16), { id: CATALOG(16), title: 'Pokémon HeartGold Version', release_year: 2009 }]);
  assert.deepEqual(await rows('SELECT slug FROM cgdb.published_games WHERE id = $1', [CATALOG(16)]), [{ slug: 'pokemon-heartgold-version-2009' }], 'a retired slug is not handed to another game');
  await db.query("UPDATE cgdb.published_games SET listed = false WHERE id = $1", [CATALOG(11)]);
  assert.equal((await slugs())[CATALOG(11)], 'resident-evil-4', 'only a title change moves the slug');
});
