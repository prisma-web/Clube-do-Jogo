import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import type { SuggestionReason } from '@clube-do-jogo/domain';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9606);
const db = connect();
const { as, asRoot, call, resetLimits, rows, step } = helpers(db, w);
const [G0, G1] = w.GAMES;

interface Person { id: string; i_follow: boolean; is_self: boolean; follows_me: boolean; reason: SuggestionReason | null }
interface Page { items: Person[]; has_more: boolean }

before(() => setup(db, w));
after(() => teardown(db));

const publish = async (...keys: UserKey[]) => {
  for (const key of keys) {
    await as(key);
    await resetLimits();
    await db.query("INSERT INTO game_logs(game_id, visibility, rating) VALUES ($1, 'public', 8)", [G0]);
  }
};
const follow = async (by: UserKey, ...targets: UserKey[]) => {
  await as(by);
  await resetLimits();
  for (const target of targets) await call('follow_user($1)', [w.U[target]]);
};
const favorite = async (key: UserKey, game: string, hidden = false) => {
  await as(key);
  await db.query('INSERT INTO favorite_games(user_id, game_id, hidden) VALUES ($1, $2, $3)', [w.U[key], game, hidden]);
};
const block = async (by: UserKey, target: UserKey) => {
  await asRoot();
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U[by], w.U[target]]);
};
const suggestions = async (reader: UserKey | null) => {
  await as(reader);
  const { items } = await call<Page>("search_people(sort => 'suggested', page_size => 40)");
  const keys = Object.keys(w.U) as UserKey[];
  return items.flatMap(item => keys.filter(key => w.U[key] === item.id).map(key => ({ key, reason: item.reason })));
};
const suggested = async (reader: UserKey | null) => (await suggestions(reader)).map(({ key }) => key).sort();
const reasonFor = async (reader: UserKey, target: UserKey) => (await suggestions(reader)).find(({ key }) => key === target)?.reason;

step('a new account gets people who publish, with no reason, and nobody who does not', async () => {
  await publish('C', 'H');
  assert.deepEqual(await suggested('F'), ['C', 'H']);
  assert.equal(await reasonFor('F', 'C'), null);
});

step('active clubmates are suggested by the club, published or not; former and banned members are not', async () => {
  assert.deepEqual(await suggestions('D').then(found => found.map(({ key, reason }) => [key, reason]).sort()), (['A', 'B', 'C'] as const)
    .map(key => [key, { kind: 'club', name: 'Clube Fase 2' }]));
  assert.deepEqual(await suggested('E'), []);
  await asRoot();
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [w.CLUB]);
  assert.deepEqual(await suggested('D'), [], 'an archived club links nobody');
});

step('people followed by people I follow appear once they publish, naming who follows them', async () => {
  await follow('D', 'C');
  await follow('C', 'H');
  assert.deepEqual(await suggested('D'), ['A', 'B'], 'already followed and unpublished people are out');
  await publish('H');
  assert.deepEqual(await reasonFor('D', 'H'), { kind: 'followed_by', name: 'Pessoa C', others: 0 });
  await follow('D', 'B');
  await follow('B', 'H');
  assert.deepEqual(await reasonFor('D', 'H'), { kind: 'followed_by', name: 'Pessoa B', others: 1 });
  await block('C', 'D');
  assert.deepEqual(await reasonFor('D', 'H'), { kind: 'followed_by', name: 'Pessoa B', others: 0 }, 'a blocked account is not named or counted');
});

step('whoever follows me comes first until I follow back', async () => {
  await follow('F', 'D');
  assert.deepEqual((await suggestions('D'))[0], { key: 'F', reason: { kind: 'follows_me' } });
  await follow('D', 'F');
  assert.ok(!(await suggested('D')).includes('F'));
});

step('a block removes each side from the other', async () => {
  await publish('A', 'D');
  await follow('A', 'D');
  await block('A', 'D');
  assert.deepEqual(await suggested('D'), ['B', 'C']);
  assert.deepEqual(await suggested('A'), ['B', 'C']);
});

step('a shared favorite is a reason only when both show it', async () => {
  await publish('H', 'C');
  await favorite('F', G0);
  await favorite('F', G1, true);
  await favorite('H', G0);
  await favorite('C', G0, true);
  await favorite('C', G1);
  assert.deepEqual(await reasonFor('F', 'H'), { kind: 'favorite', title: 'Jogo fase 2 0' });
  assert.equal(await reasonFor('F', 'C'), null);
});

step('pages of one day do not repeat or skip anybody, and the next day changes the order', async () => {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(`INSERT INTO profiles(id, name) SELECT ('00000000-0000-4000-9607-' || lpad(n::text, 12, '0'))::uuid, 'Gente ' || n FROM generate_series(1, 50) n`);
  await db.query(`INSERT INTO game_logs(user_id, game_id, visibility, rating, created_at)
    SELECT id, $1, 'public', 8, now() - interval '1 hour' FROM profiles WHERE id::text LIKE '00000000-0000-4000-9607-%'`, [G0]);
  await db.query('SET LOCAL session_replication_role = origin');
  await as('F');
  const page = async (offset: number, size: number) => (await call<Page>("search_people(sort => 'suggested', page_offset => $1, page_size => $2)", [offset, size])).items.map(({ id }) => id);
  const whole = await page(0, 30);
  assert.equal(new Set(whole).size, 30);
  assert.deepEqual([...await page(0, 12), ...await page(12, 18)], whole);
  await asRoot();
  const [{ source }] = await rows<{ source: string }>("SELECT pg_get_functiondef('private.suggested_people(integer, integer)'::regprocedure) AS source");
  await db.query(source.replace("'America/Fortaleza')::date", "'America/Fortaleza')::date + 1"));
  await as('F');
  assert.notDeepEqual(await page(0, 30), whole);
});

step('signed out there is no network: recent activity, without reasons', async () => {
  await publish('C', 'H');
  assert.deepEqual((await suggestions(null)).sort((a, b) => a.key.localeCompare(b.key)), [{ key: 'C', reason: null }, { key: 'H', reason: null }]);
});
