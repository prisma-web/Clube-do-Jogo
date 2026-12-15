import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { connect, DB_URL } from './phase2-helpers';

const db = connect();
const CATALOG = '00000000-0000-4000-9702-000000000001';
const GAME = '00000000-0000-4000-9702-000000000002';
const ELSEWHERE = '00000000-0000-4000-9702-000000000003';

const cgdbUrl = new URL(DB_URL);
cgdbUrl.searchParams.set('options', '-c search_path=cgdb');
const map = (...args: string[]) =>
  spawnSync('npx', ['tsx', 'apps/operations-worker/src/map-catalog.ts', CATALOG, GAME, ...args], {
    encoding: 'utf8',
    env: { ...process.env, APP_DATABASE_URL: DB_URL, CATALOG_DATABASE_URL: cgdbUrl.toString() },
  });
const links = async () => ({
  club: (await db.query('SELECT catalog_id, game_id FROM public.catalog_game_links WHERE catalog_id = $1', [CATALOG])).rows,
  visitors: (await db.query("SELECT catalog_id, game_id, previous_game->'igdb_id' AS igdb_id, previous_game->>'title' AS title FROM cgdb.production_game_links WHERE catalog_id = $1", [CATALOG])).rows,
});
const pair = { catalog_id: CATALOG, game_id: GAME };

async function forget() {
  await db.query('DELETE FROM public.catalog_game_links WHERE catalog_id = $1', [CATALOG]);
  await db.query('DELETE FROM cgdb.production_game_links WHERE catalog_id = $1 OR game_id = $2', [CATALOG, GAME]);
}

before(async () => {
  await db.connect();
  await db.query("INSERT INTO cgdb.catalog_index(id, title) VALUES ($1, 'Hades')", [CATALOG]);
  await db.query("INSERT INTO public.games(id, title, igdb_id) VALUES ($1, 'Hades (2020)', 113112)", [GAME]);
});
after(async () => {
  await forget();
  await db.query('DELETE FROM public.games WHERE id = $1', [GAME]);
  await db.query('DELETE FROM cgdb.catalog_index WHERE id = $1', [CATALOG]);
  await db.end();
});

test('a preview writes neither link', async () => {
  const { status, stderr } = map();
  assert.equal(status, 0, stderr);
  assert.deepEqual(await links(), { club: [], visitors: [] });
});

test('mapping a game gives members and visitors the same link, and running it again repairs a missing half', async () => {
  const both = { club: [pair], visitors: [{ ...pair, igdb_id: 113112, title: 'Hades (2020)' }] };
  assert.equal(map('--apply').status, 0);
  assert.deepEqual(await links(), both);
  assert.equal(map('--apply').status, 0);
  assert.deepEqual(await links(), both);
  await db.query('DELETE FROM cgdb.production_game_links WHERE catalog_id = $1', [CATALOG]);
  assert.equal(map('--apply').status, 0);
  assert.deepEqual(await links(), both);
});

test('a club link that fails to save leaves visitors without one', async () => {
  await forget();
  await db.query(`CREATE FUNCTION public.refuse_test_link() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN IF NEW.catalog_id = '${CATALOG}' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END$$`);
  await db.query('CREATE TRIGGER refuse_test_link BEFORE INSERT ON public.catalog_game_links FOR EACH ROW EXECUTE FUNCTION public.refuse_test_link()');
  try {
    assert.notEqual(map('--apply').status, 0);
    assert.deepEqual(await links(), { club: [], visitors: [] });
  } finally {
    await db.query('DROP TRIGGER refuse_test_link ON public.catalog_game_links');
    await db.query('DROP FUNCTION public.refuse_test_link()');
  }
});

test('a game visitors already see as another catalog entry is refused before either side changes', async () => {
  await forget();
  await db.query("INSERT INTO cgdb.production_game_links(catalog_id, game_id, previous_game) VALUES ($1, $2, '{}')", [ELSEWHERE, GAME]);
  const { status, stderr } = map('--apply');
  assert.notEqual(status, 0);
  assert.match(stderr, /conflicts/);
  assert.deepEqual(await links(), { club: [], visitors: [] });
  const { rows } = await db.query('SELECT catalog_id FROM cgdb.production_game_links WHERE game_id = $1 AND reverted_at IS NULL', [GAME]);
  assert.deepEqual(rows, [{ catalog_id: ELSEWHERE }]);
});

test('when the visitors link fails after the club link is saved, the error says so and a rerun completes it', async () => {
  await forget();
  await db.query(`CREATE FUNCTION cgdb.refuse_test_link() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN IF NEW.catalog_id = '${CATALOG}' THEN RAISE EXCEPTION 'catalog offline'; END IF; RETURN NEW; END$$`);
  await db.query('CREATE TRIGGER refuse_test_link BEFORE INSERT ON cgdb.production_game_links FOR EACH ROW EXECUTE FUNCTION cgdb.refuse_test_link()');
  try {
    const { status, stderr } = map('--apply');
    assert.notEqual(status, 0);
    assert.match(stderr, /Members now see the link, but visitors' link was not saved \(catalog offline\): run again/);
    assert.deepEqual(await links(), { club: [pair], visitors: [] });
  } finally {
    await db.query('DROP TRIGGER refuse_test_link ON cgdb.production_game_links');
    await db.query('DROP FUNCTION cgdb.refuse_test_link()');
  }
  assert.equal(map('--apply').status, 0);
  assert.deepEqual(await links(), { club: [pair], visitors: [{ ...pair, igdb_id: 113112, title: 'Hades (2020)' }] });
});
