import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { issuer, session, URLS, type Person } from './neon-session';

const id = (n: number) => `00000000-0000-4000-d0d0-${String(n).padStart(12, '0')}`;
const person = (n: number): Person => ({ id: id(n), email: `leitura${n}@gmail.com`, sessionId: randomUUID() });
const [OPEN, LOCKED, GONE] = [person(1), person(2), person(3)];
const GAME = id(101);
const REVIEW = 'Uma resenha com texto suficiente para aparecer na página do jogo.';

const db = new pg.Client({ connectionString: URLS.app });
const s = session(db, await issuer());
type Page = { items: Array<{ user: { id: string } }> };
const people = async (name: string) => (await s.call<Page>(`${name}($1)`, [GAME])).items.map(({ user }) => user.id).sort();

before(async () => {
  await db.connect();
  await s.begin();
  await s.asService();
  for (const who of [OPEN, LOCKED, GONE]) await s.call('ensure_profile($1, $2)', [who.id, 'Pessoa']);
  await s.asOwner();
  await db.query("INSERT INTO games(id, title) VALUES ($1, 'Jogo')", [GAME]);
  for (const who of [OPEN, LOCKED, GONE]) {
    await s.asUser(who);
    for (const visibility of ['public', 'followers', 'private']) {
      await db.query('INSERT INTO game_logs(game_id, visibility, rating, review) VALUES ($1, $2, 8, $3)', [GAME, visibility, REVIEW]);
      const { rows } = await db.query('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [visibility, visibility]);
      await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [rows[0].id, GAME]);
    }
  }
  await s.asOwner();
  await db.query(
    "INSERT INTO account_preferences(user_id, library_visibility, profile_locked) VALUES ($1, 'private', true) ON CONFLICT (user_id) DO UPDATE SET library_visibility = 'private', profile_locked = true",
    [LOCKED.id],
  );
  await db.query('UPDATE profiles SET deleted_at = now() WHERE id = $1', [GONE.id]);
});

after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

test('the service role gets from the public functions what anon gets, plus only the accounts marked as deleted', async () => {
  for (const name of ['public_game_reviews', 'public_game_lists']) {
    await s.asAnon();
    assert.deepEqual(await people(name), [OPEN.id], `${name} as anon`);
    await s.asService();
    const seen = await people(name);
    assert.deepEqual(seen, [OPEN.id, GONE.id], `${name} as service_role`);
    const live = (await db.query('SELECT id::text AS id FROM profiles WHERE id = ANY ($1) AND deleted_at IS NULL', [seen])).rows.map((row) => row.id);
    assert.deepEqual(live, [OPEN.id], 'the filter the site applies');
  }
});

test('the club card is the same for anon and the service role, and an archived club has none', async () => {
  await s.asUser(OPEN);
  const club = await s.call<string>('(create_club($1, $2)).id', ['Clube Leitura', 'clube-leitura']);
  const card = () => s.call('public_club_card($1, true)', ['clube-leitura']);
  await s.asAnon();
  const visitor = await card();
  assert.ok(visitor);
  await s.asService();
  assert.deepEqual(await card(), visitor);
  await s.asOwner();
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [club]);
  await s.asService();
  assert.equal(await card(), null);
});
