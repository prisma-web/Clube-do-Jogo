import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9601);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step, notifications } = helpers(db, w);
const [CLUB_GAME, G1, G2, G3] = w.GAMES;
const OWNER = 'C', FOLLOWER = 'H', PENDING = 'F', CLUBMATE = 'D', STRANGER = 'G', BLOCKED = 'A';
const OUTSIDERS = [PENDING, CLUBMATE, STRANGER, BLOCKED, null] as const;

before(async () => {
  await setup(db, w);
  await as(OWNER);
  await resetLimits();
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U[OWNER]]);
  await db.query(`INSERT INTO game_logs(game_id, visibility, rating, review, status_after) VALUES
    ($1, 'public', 8, 'Uma resenha pública com tamanho suficiente para o Início.', 'playing'), ($2, 'followers', 6, NULL, 'finished'), ($3, 'private', 2, NULL, 'finished')`, [G1, G2, G3]);
  const [list] = await rows<{ id: string }>("INSERT INTO game_lists(title, visibility) VALUES ('Pública', 'public') RETURNING id");
  await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2), ($1, $3), ($1, $4)', [list.id, G1, G2, G3]);
  await db.query('INSERT INTO favorite_games(user_id, game_id, position, hidden) VALUES ($1, $2, 1, false), ($1, $3, NULL, true)', [w.U[OWNER], G1, G2]);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [w.U[OWNER], G3]);
  await db.query("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'playing') ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'playing'", [w.U[OWNER], G1]);
  await db.query("INSERT INTO user_platforms(user_id, igdb_platform_id, name) VALUES ($1, 48, 'PS4')", [w.U[OWNER]]);
  await db.query("UPDATE profiles SET bio = 'Oi', backdrop_game_ids = $2, backdrop_tone = 'teal', favorite_genres = '{rpg}' WHERE id = $1", [w.U[OWNER], [G1]]);
  await asRoot();
  await db.query("INSERT INTO game_progress(user_id, game_id, status) VALUES ($1, $2, 'started') ON CONFLICT (user_id, game_id) DO NOTHING", [w.U[OWNER], CLUB_GAME]);
  await as(FOLLOWER);
  await resetLimits();
  assert.equal(await call('follow_user($1)', [w.U[OWNER]]), true);
  await asRoot();
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U[OWNER], w.U[BLOCKED]]);
  await as(OWNER);
  await lock(true);
  await as(PENDING);
  await resetLimits();
  assert.equal(await call('follow_user($1)', [w.U[OWNER]]), false, 'asking is not following');
});
after(() => teardown(db));

const lock = (locked: boolean) =>
  db.query('INSERT INTO account_preferences(user_id, profile_locked) VALUES (auth.uid(), $1) ON CONFLICT (user_id) DO UPDATE SET profile_locked = excluded.profile_locked', [locked]);

const PERSONAL = { game_logs: 'user_id', game_statuses: 'user_id', game_lists: 'owner_id', favorite_games: 'user_id', backlogs: 'user_id',
  completed_games: 'user_id', user_platforms: 'user_id' } as const;

async function seen(reader: UserKey | null) {
  await as(reader);
  await resetLimits();
  const found: Record<string, number> = {};
  for (const [table, column] of Object.entries(PERSONAL))
    found[table] = (await attempt(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [w.U[OWNER]])).rows.length;
  found.game_list_items = (await attempt('SELECT 1 FROM game_list_items WHERE game_id = ANY ($1)', [w.GAMES])).rows.length;
  return found;
}

const NOTHING = { game_logs: 0, game_statuses: 0, game_lists: 0, favorite_games: 0, backlogs: 0, completed_games: 0, user_platforms: 0, game_list_items: 0 };

type Card = Record<string, unknown> & { can_view: boolean; profile_locked: boolean; follow_requested: boolean };
const card = () => call<Card>('public_profile($1)', [w.U[OWNER]]);
const mentions = (value: unknown) => JSON.stringify(value ?? null).includes(w.U[OWNER]);

step('an approved follower and the owner see everything the visibility of each item allows', async () => {
  const follower = await seen(FOLLOWER);
  assert.deepEqual([follower.game_logs, follower.game_lists, follower.favorite_games, follower.game_list_items], [2, 1, 1, 3]);
  const profile = await card();
  assert.deepEqual([profile.can_view, profile.backdrop_tone, profile.favorite_genres], [true, 'teal', ['rpg']]);
  assert.equal((await call<{ people: unknown[] }>('profile_follows($1)', [w.U[OWNER]])).people.length, 1);
  assert.equal((await call<{ logs: number }>('profile_stats($1)', [w.U[OWNER]])).logs, 2);
  assert.ok((await seen(OWNER)).game_logs > follower.game_logs, 'the private one too');
  assert.equal((await card()).can_view, true);
});

step('everyone else gets the photo, the name, the sentence and the two counts, and no rows at all', async () => {
  for (const reader of OUTSIDERS) {
    const who = reader ?? 'signed out';
    assert.deepEqual(await seen(reader), NOTHING, who);
    const { id, name, bio, can_view, profile_locked, follow_requested, profile_themes, avatar_url, avatar_crop, ...rest } = await card();
    assert.deepEqual([id, name, bio, can_view, profile_locked, follow_requested], [w.U[OWNER], 'Pessoa C', 'Oi', false, true, reader === PENDING], who);
    assert.ok(profile_themes !== undefined && avatar_url === null && avatar_crop === null);
    assert.deepEqual(Object.values(rest).filter((value) => value !== null), [], `${who}: cover, genres, theme and dates stay hidden`);
    const stats = await call<Record<string, unknown>>('profile_stats($1)', [w.U[OWNER]]);
    assert.deepEqual([stats.visible, stats.followers, stats.following, stats.logs, stats.lists, stats.finished, stats.reviews, stats.average_rating],
      [true, 1, 0, 0, 0, 0, 0, null], `${who}: an installed app still reads the counts`);
    assert.equal(await call('profile_follows($1)', [w.U[OWNER]]), null, `${who}: who follows whom`);
    assert.deepEqual(await call('profile_backdrop_game_ids($1)', [w.U[OWNER]]), [], who);
    assert.equal(await call('can_view_profile($1)', [w.U[OWNER]]), false, who);
    if (reader) assert.equal(await call('profile_goty($1, 2026)', [w.U[OWNER]]), null, who);
  }
});

step('the community sections do not show what is locked', async () => {
  await asRoot();
  await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $3), ($2, $3) ON CONFLICT DO NOTHING', [w.U[STRANGER], w.U[CLUBMATE], G1]);
  for (const reader of OUTSIDERS) {
    const who = reader ?? 'signed out';
    await as(reader);
    await resetLimits();
    const home = await call<Record<string, unknown>>('explore_home()');
    assert.equal(mentions([home.reviews, home.lists]), false, `${who}: reviews and lists`);
    assert.equal(mentions(await call("search_lists('Pública')")), false, `${who}: list search`);
    const people = await call<{ items: Array<Record<string, unknown>> }>("search_people('Pessoa C')");
    const found = people.items.find((person) => person.id === w.U[OWNER]);
    if (reader === BLOCKED) {
      assert.equal(found, undefined, `${who}: a blocked pair never finds each other`);
      continue;
    }
    assert.deepEqual([found?.profile_locked, found?.favorites, found?.last_public_at ?? null], [true, [], null], `${who}: found by name, with nothing of the diary`);
    const listed = await call<{ items: Array<Record<string, unknown>> }>('search_people(page_size => 40)');
    if (reader === STRANGER || reader === null) assert.equal(listed.items.some((person) => person.id === w.U[OWNER]), false, `${who}: not offered without a search`);
  }
  await as(CLUBMATE);
  const found = (await call<{ items: Array<Record<string, unknown>> }>("search_people('Pessoa C')")).items[0];
  assert.deepEqual([found.id, found.profile_locked, found.favorites], [w.U[OWNER], true, []], 'a club-mate finds the person, without favourites');
  const suggested = (await call<{ items: Array<Record<string, unknown>> }>("search_people(sort => 'suggested')")).items.find((person) => person.id === w.U[OWNER]);
  assert.deepEqual([suggested?.favorites, (suggested?.reason as { kind: string }).kind], [[], 'club']);
  const friends = await call<Record<string, unknown>>('explore_friends()');
  assert.equal(mentions([friends.playing, friends.activity, friends.lists]), false, 'what club friends play');
  assert.equal(mentions(await call('friend_activity()')), false);
  await as(FOLLOWER);
  assert.equal(mentions(await call('friend_activity()')), true, 'the feed of an approved follower has it');
  await as(OWNER);
  assert.equal(await call('can_view_profile($1)', [w.U[OWNER]]), true);
});

step('the club keeps what happens in the club', async () => {
  const progress = async () => (await rows<{ game_id: string }>('SELECT game_id FROM game_progress WHERE user_id = $1', [w.U[OWNER]])).map((row) => row.game_id);
  await as(CLUBMATE);
  assert.deepEqual(await progress(), [CLUB_GAME], 'the progress in the game of the club, and no other game');
  assert.equal((await rows('SELECT name FROM profiles WHERE id = $1', [w.U[OWNER]])).length, 1, 'name and photo in the member list');
  assert.equal((await attempt('SELECT backdrop_game_ids FROM profiles WHERE id = $1', [w.U[OWNER]])).error?.code, '42501', 'never the cover');
  await as(BLOCKED);
  assert.deepEqual(await progress(), []);
  for (const reader of [STRANGER, PENDING] as const) {
    await as(reader);
    assert.deepEqual(await progress(), [], reader);
  }
});

step('a request waits for the owner, who accepts or refuses it', async () => {
  const incoming = async () => {
    await as(OWNER);
    return (await call<Array<{ id: string; name: string }>>('my_follow_requests()')).map((person) => person.id);
  };
  assert.deepEqual(await incoming(), [w.U[PENDING]]);
  assert.deepEqual((await notifications(OWNER, 'follow_request')).map((n) => [n.actor_id, n.payload.actor_name, n.href, n.club_id]),
    [[w.U[PENDING], 'Pessoa F', `/perfil/${w.U[PENDING]}`, null]]);
  assert.equal((await call<{ total: number }>('unread_notification_summary()')).total, 1, 'the badge counts it');
  await as(PENDING);
  assert.equal(await call('follow_user($1)', [w.U[OWNER]]), false, 'asking twice is one request');
  assert.equal((await rows('SELECT 1 FROM user_follows')).length, 0);
  assert.equal((await notifications(OWNER, 'follow_request')).length, 1);
  assert.match((await attempt('INSERT INTO follow_requests(requester_id, target_id) VALUES ($1, $2)', [w.U[PENDING], w.U.B])).error?.message || '', /permission denied/);
  assert.equal(await call('answer_follow_request($1, true)', [w.U[PENDING]]), false, 'nobody accepts their own request');

  assert.equal(await call('unfollow_user($1)', [w.U[OWNER]]), false);
  assert.deepEqual(await incoming(), [], 'cancelled');
  assert.equal((await notifications(OWNER, 'follow_request')).length, 0, 'and its notification goes with it');

  await as(PENDING);
  await call('follow_user($1)', [w.U[OWNER]]);
  await as(OWNER);
  assert.equal(await call('answer_follow_request($1, false)', [w.U[PENDING]]), true);
  assert.deepEqual(await incoming(), [], 'refused');
  assert.deepEqual(await seen(PENDING), NOTHING);
  assert.deepEqual(await notifications(PENDING), [], 'a refusal is silent');

  await call('follow_user($1)', [w.U[OWNER]]);
  await as(OWNER);
  assert.equal(await call('answer_follow_request($1, true)', [w.U[PENDING]]), true);
  assert.equal(await call('answer_follow_request($1, true)', [w.U[PENDING]]), false, 'nothing left to answer');
  assert.equal((await seen(PENDING)).game_logs, 2, 'accepted');
  assert.deepEqual((await notifications(PENDING)).map((n) => [n.kind, n.href]), [['follow_accepted', `/perfil/${w.U[OWNER]}`]]);
  await as(OWNER);
  assert.equal(await call('remove_follower($1)', [w.U[PENDING]]), true);
  assert.deepEqual(await seen(PENDING), NOTHING, 'removed');
  await as(null);
  for (const fn of ['my_follow_requests()', "answer_follow_request(gen_random_uuid(), true)"])
    assert.match((await failure(fn)) || '', /permission denied/);
});

step('unlocking accepts who was waiting; locking keeps who already follows', async () => {
  await as(OWNER);
  await lock(false);
  assert.deepEqual(await rows('SELECT 1 FROM follow_requests'), []);
  assert.equal((await seen(PENDING)).game_logs, 2);
  assert.equal((await seen(STRANGER)).game_logs, 1, 'open again');
  await as(OWNER);
  await lock(true);
  assert.equal((await seen(PENDING)).game_logs, 2);
  assert.deepEqual(await seen(STRANGER), NOTHING);
});

step('blocking wins over a follow and over a request', async () => {
  await as(OWNER);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2), ($1, $3)', [w.U[OWNER], w.U[PENDING], w.U[FOLLOWER]]);
  assert.deepEqual(await call('my_follow_requests()'), []);
  for (const reader of [PENDING, FOLLOWER, BLOCKED] as const) {
    assert.deepEqual(await seen(reader), NOTHING, reader);
    assert.equal(await failure('follow_user($1)', [w.U[OWNER]]), 'follow_not_allowed');
  }
  await as(OWNER);
  await lock(false);
  for (const reader of [PENDING, FOLLOWER, BLOCKED] as const) {
    assert.deepEqual(await seen(reader), NOTHING, `${reader}: also on an open profile`);
    assert.equal((await card()).can_view, false);
  }
});

step('the owner previews the profile as each visitor gets it', async () => {
  const preview = async (follower: boolean) => {
    const count = async (fn: string) => (await rows(`SELECT 1 FROM ${fn}($1)`, [follower])).length;
    return [await count('profile_preview_logs'), await count('profile_preview_lists'), await count('profile_preview_favorites'),
      (await call<{ logs: number }>('profile_preview_stats($1)', [follower])).logs, (await call<{ profile: boolean }>('profile_preview_access($1)', [follower])).profile];
  };
  await as(OWNER);
  assert.deepEqual(await preview(false), [0, 0, 0, 0, false]);
  assert.deepEqual(await preview(true), [2, 1, 1, 2, true]);
});

step('new accounts share with everyone unless they choose otherwise', async () => {
  await asRoot();
  await db.query('DELETE FROM account_preferences WHERE user_id = $1', [w.U[STRANGER]]);
  const [fresh] = await rows('INSERT INTO account_preferences(user_id) VALUES ($1) RETURNING diary_visibility, profile_locked', [w.U[STRANGER]]);
  assert.deepEqual(fresh, { diary_visibility: 'public', profile_locked: false });
});

step('every table with personal rows answers to the one rule', async () => {
  await asRoot();
  const covered = await rows<{ tablename: string }>("SELECT tablename FROM pg_policies WHERE policyname = 'profile_access' AND permissive = 'RESTRICTIVE' AND qual LIKE '%hidden_profile_ids%' ORDER BY 1");
  assert.deepEqual(covered.map((row) => row.tablename), [...Object.keys(PERSONAL), 'game_progress'].sort());
  assert.deepEqual(await rows("SELECT policyname FROM pg_policies WHERE tablename = 'favorite_games' AND cmd = 'SELECT' AND qual ILIKE '%auth.role()%'"), []);
});
