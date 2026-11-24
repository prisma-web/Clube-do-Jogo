// Phase 2 diary (supabase/migrations/20261127050000_phase2_diary.sql): visibility of logs and
// lists, follows and blocks, profile privacy, statuses and their sync with the legacy library,
// favorites, lists, friend_activity, follow_suggestions and profile_stats.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/phase2-diary.test.ts
import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9204);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const log = async (game: string, visibility: string, extra: Record<string, unknown> = {}) =>
  (await rows<{ id: string }>(
    `INSERT INTO game_logs(game_id, visibility, played_on, status_after, rating, liked, review, spoiler, platform, replay)
     VALUES ($1, $2, coalesce($3::date, current_date), $4, $5, coalesce($6, false), $7, coalesce($8, false), $9, coalesce($10, false)) RETURNING id`,
    [game, visibility, extra.played_on ?? null, extra.status_after ?? null, extra.rating ?? null, extra.liked ?? null, extra.review ?? null,
      extra.spoiler ?? null, extra.platform ?? null, extra.replay ?? null]))[0].id;
const visibleLogs = async (author: UserKey) => (await rows<{ visibility: string }>('SELECT visibility FROM game_logs WHERE user_id = $1 ORDER BY visibility', [w.U[author]])).map(r => r.visibility);
const profileNames = async () => (await rows<{ name: string }>('SELECT name FROM profiles WHERE id = ANY($1) ORDER BY name', [Object.values(w.U)])).map(r => r.name.slice(-1)).join('');
const status = async (user: UserKey, game: string) => {
  await asRoot();
  return (await rows<{ status: string }>('SELECT status FROM game_statuses WHERE user_id = $1 AND game_id = $2', [w.U[user], game]))[0]?.status ?? null;
};
const inBacklog = async (user: UserKey, game: string) => {
  await asRoot();
  return (await rows('SELECT 1 FROM backlogs WHERE user_id = $1 AND game_id = $2', [w.U[user], game])).length === 1;
};

before(() => setup(db, w));
after(() => teardown(db));

step('log visibility: public for everyone signed in, followers for followers, private for the author', async () => {
  await as('H');
  await log(G0, 'public', { rating: 9, review: 'Obra-prima' });
  await log(G1, 'followers', { rating: 7 });
  await log(G2, 'private', { rating: 3, review: 'Segredo' });
  assert.deepEqual(await visibleLogs('H'), ['followers', 'private', 'public']);
  await as('C');
  assert.deepEqual(await visibleLogs('H'), ['public'], 'a stranger sees the public log only');
  assert.equal(await call('follow_user($1)', [w.U.H]), true);
  assert.deepEqual(await visibleLogs('H'), ['followers', 'public'], 'a follower also sees followers-only');
  assert.equal(await call('unfollow_user($1)', [w.U.H]), false);
  assert.deepEqual(await visibleLogs('H'), ['public']);
  // Signed out (20261130060000_public_profiles.sql): the public log only, and no write.
  await as(null);
  assert.deepEqual(await visibleLogs('H'), ['public'], 'without a session: public only');
  assert.match((await attempt("INSERT INTO game_logs(user_id, game_id, visibility) VALUES ($1, $2, 'public')", [w.U.H, G0])).error?.message || '', /permission denied/);
  // Writes: only as yourself, only your own rows.
  await as('C');
  assert.match((await attempt("INSERT INTO game_logs(user_id, game_id, visibility) VALUES ($1, $2, 'public')", [w.U.H, G0])).error?.message || '', /row-level security/);
  assert.equal((await rows("UPDATE game_logs SET review = 'vandalismo' WHERE user_id = $1 RETURNING 1", [w.U.H])).length, 0);
  assert.equal((await rows('DELETE FROM game_logs WHERE user_id = $1 RETURNING 1', [w.U.H])).length, 0);
  const defaulted = (await rows<{ visibility: string; user_id: string }>('INSERT INTO game_logs(game_id) VALUES ($1) RETURNING visibility, user_id', [G3]))[0];
  assert.deepEqual(defaulted, { visibility: 'private', user_id: w.U.C }, 'no choice means private, and the author is the session user');
});

step('log limits: half-star rating 1-10, review 5,000, no future dates', async () => {
  await as('C');
  const bad = async (extra: Record<string, unknown>) => (await attempt(
    'INSERT INTO game_logs(game_id, rating, review, played_on, platform) VALUES ($1, $2, $3, coalesce($4::date, current_date), $5)',
    [G0, extra.rating ?? null, extra.review ?? null, extra.played_on ?? null, extra.platform ?? null])).error;
  assert.equal((await bad({ rating: 0 }))?.constraint, 'game_logs_rating_range');
  assert.equal((await bad({ rating: 11 }))?.constraint, 'game_logs_rating_range');
  assert.equal((await bad({ review: 'x'.repeat(5001) }))?.constraint, 'game_logs_review_limit');
  assert.equal((await bad({ platform: 'x'.repeat(81) }))?.constraint, 'game_logs_platform_limit');
  assert.equal((await bad({ played_on: '2999-01-01' }))?.message, 'log_date_future');
  assert.equal(await bad({ rating: 10, review: 'x'.repeat(5000), platform: 'Steam Deck' }), null);
  assert.match((await attempt('UPDATE game_logs SET game_id = $1', [G1])).error?.message || '', /permission denied/);
  assert.match((await attempt("INSERT INTO game_logs(game_id, visibility) VALUES ($1, 'club')", [G0])).error?.constraint || '', /game_logs_visibility_check/);
});

step('follows: only towards a visible profile, never yourself, removed by a block', async () => {
  await as('C');
  assert.equal(await failure('follow_user($1)', [w.U.C]), 'follow_invalid');
  assert.equal(await failure('follow_user($1)', [w.id(999)]), 'follow_not_allowed', 'unknown id');
  assert.equal(await call('follow_user($1)', [w.U.D]), true, 'a club co-member');
  assert.equal(await call('follow_user($1)', [w.U.D]), true, 'idempotent');
  assert.deepEqual(await rows('SELECT follower_id, followee_id FROM user_follows'), [{ follower_id: w.U.C, followee_id: w.U.D }]);
  await as('B');
  assert.deepEqual(await rows('SELECT 1 FROM user_follows'), [], 'the follow graph of others is not readable');
  assert.match((await attempt('INSERT INTO user_follows(follower_id, followee_id) VALUES ($1, $2)', [w.U.B, w.U.F])).error?.message || '', /permission denied/);
  // Profiles are public (20261130060000_public_profiles.sql): anyone can follow anyone not blocked.
  await as('F');
  assert.equal(await call('follow_user($1)', [w.U.C]), true, 'no club in common, nothing public: still followable');
  await as('C');
  assert.equal(await call('follow_user($1)', [w.U.F]), true, 'and a follower can be followed back');
  assert.equal(await call('remove_follower($1)', [w.U.F]), true);
  await as('F');
  assert.equal(await call('follow_user($1)', [w.U.C]), true);
  // D blocks C: both directions end and cannot be recreated.
  await as('D');
  await db.query('SELECT follow_user($1)', [w.U.C]);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.D, w.U.C]);
  assert.deepEqual(await rows('SELECT 1 FROM user_follows WHERE follower_id = $1 OR followee_id = $1', [w.U.D]), []);
  await as('C');
  assert.equal(await failure('follow_user($1)', [w.U.D]), 'follow_not_allowed');
  await as(null);
  assert.match((await failure('follow_user($1)', [w.U.C])) || '', /permission denied/);
});

step('a block hides logs and lists in both directions, even public ones', async () => {
  await as('H');
  await log(G0, 'public');
  await db.query("INSERT INTO game_lists(title, visibility) VALUES ('Pública', 'public')");
  await as('C');
  await log(G1, 'public');
  assert.deepEqual(await visibleLogs('H'), ['public']);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.C, w.U.H]);
  assert.deepEqual(await visibleLogs('H'), [], 'the blocker stops seeing the blocked author');
  assert.equal((await rows('SELECT 1 FROM game_lists WHERE owner_id = $1', [w.U.H])).length, 0);
  assert.equal(await profileNames(), 'ABCDEG', 'and the profile is no longer reachable through public content');
  await as('H');
  assert.deepEqual(await visibleLogs('C'), [], 'the blocked person stops seeing the blocker');
  assert.deepEqual(await visibleLogs('H'), ['public'], 'own rows are untouched');
  // Nothing tells H who blocked them: not the table, and the helper is not an API function.
  assert.deepEqual(await rows('SELECT 1 FROM user_blocks'), []);
  assert.deepEqual(await rows("SELECT to_regprocedure('public.blocked_pair_ids()') AS exposed"), [{ exposed: null }]);
  assert.deepEqual((await rows<{ ids: string[] }>('SELECT private.blocked_pair_ids() AS ids'))[0].ids, [w.U.C], 'policies can still use it');
});

step('profiles: co-members as before, plus people you follow, your followers and public authors', async () => {
  await as('C');
  assert.equal(await profileNames(), 'ABCDEG', 'club members of any status (20261126050000), nobody else');
  await as('F');
  assert.equal(await profileNames(), 'F', 'no club, no follows: only yourself');
  await as('H');
  await log(G0, 'followers');
  await as('F');
  assert.equal(await profileNames(), 'F', 'followers-only content does not expose the author');
  await as('H');
  await log(G1, 'public');
  await as('F');
  assert.equal(await profileNames(), 'FH', 'a public log makes the author readable');
  assert.deepEqual(await rows('SELECT name, bio FROM profiles WHERE id = $1', [w.U.H]), [{ name: 'Pessoa H', bio: null }]);
  assert.match((await attempt('SELECT email FROM profiles WHERE id = $1', [w.U.H])).error?.message || '', /permission denied/, 'never the e-mail');
  await as('F');
  await db.query('SELECT follow_user($1)', [w.U.H]);
  await as('H');
  assert.equal(await profileNames(), 'FH', 'H sees their follower');
  await db.query('DELETE FROM game_logs');
  await as('F');
  assert.equal(await profileNames(), 'FH', 'still followed, so still readable');
  await db.query('SELECT unfollow_user($1)', [w.U.H]);
  assert.equal(await profileNames(), 'F');
  // A public list has the same effect as a public log.
  await as('H');
  await db.query("INSERT INTO game_lists(title, visibility) VALUES ('Top', 'public')");
  await as('F');
  assert.equal(await profileNames(), 'FH');
});

step('statuses: backfill sources, and the legacy library keeps them in step', async () => {
  // Legacy rows written before the migration (triggers off), then the same backfill statements.
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2), ($1, $3)', [w.U.C, G0, G1]);
  await db.query('INSERT INTO completed_games(user_id, game_id) VALUES ($1, $2)', [w.U.C, G1]);
  await db.query("INSERT INTO game_progress(user_id, game_id, status) VALUES ($1, $2, 'started'), ($1, $3, 'finished')", [w.U.C, G2, G3]);
  await db.query('SET LOCAL session_replication_role = origin');
  const backfill = async () => {
    await db.query("SELECT set_config('clube.sync_origin', 'library', true)");
    await db.query(`INSERT INTO game_statuses(user_id, game_id, status) SELECT user_id, game_id, 'finished' FROM game_progress WHERE status = 'finished' AND user_id = $1 ON CONFLICT DO NOTHING`, [w.U.C]);
    await db.query(`INSERT INTO game_statuses(user_id, game_id, status) SELECT user_id, game_id, 'finished' FROM completed_games WHERE user_id = $1 ON CONFLICT DO NOTHING`, [w.U.C]);
    await db.query(`INSERT INTO game_statuses(user_id, game_id, status) SELECT user_id, game_id, 'playing' FROM game_progress WHERE status = 'started' AND user_id = $1 ON CONFLICT DO NOTHING`, [w.U.C]);
    await db.query(`INSERT INTO game_statuses(user_id, game_id, status) SELECT user_id, game_id, 'want' FROM backlogs WHERE user_id = $1 ON CONFLICT DO NOTHING`, [w.U.C]);
    await db.query("SELECT set_config('clube.sync_origin', '', true)");
  };
  await backfill();
  const all = async () => Object.fromEntries((await rows<{ game_id: string; status: string }>('SELECT game_id, status FROM game_statuses WHERE user_id = $1', [w.U.C])).map(r => [w.GAMES.indexOf(r.game_id), r.status]));
  assert.deepEqual(await all(), { 0: 'want', 1: 'finished', 2: 'playing', 3: 'finished' }, 'backlog -> want, completed -> finished (wins over backlog), progress -> playing/finished');
  await db.query("UPDATE game_statuses SET status = 'abandoned' WHERE user_id = $1 AND game_id = $2", [w.U.C, G2]);
  await backfill();
  assert.deepEqual(await all(), { 0: 'want', 1: 'finished', 2: 'abandoned', 3: 'finished' }, 'repeating the backfill changes nothing');
  assert.equal(await inBacklog('C', G1), true, 'the backfill never touched the legacy rows');
  // The current clients keep writing the legacy tables.
  await as('D');
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.D, G0]);
  assert.equal(await status('D', G0), 'want');
  await as('D');
  await db.query("INSERT INTO game_progress(user_id, game_id, status) VALUES ($1, $2, 'started')", [w.U.D, G0]);
  assert.equal(await status('D', G0), 'playing');
  assert.equal(await inBacklog('D', G0), true, 'a change that came from the library never removes library rows');
  await as('D');
  await db.query("UPDATE game_progress SET status = 'finished' WHERE user_id = $1 AND game_id = $2", [w.U.D, G0]);
  assert.equal(await status('D', G0), 'finished');
  await as('D');
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.D, G1]);
  await db.query('DELETE FROM backlogs WHERE user_id = $1 AND game_id = $2', [w.U.D, G1]);
  assert.equal(await status('D', G1), null, 'removing from the backlog removes "want"');
  await as('D');
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.D, G2]);
  await db.query('INSERT INTO completed_games(user_id, game_id) VALUES ($1, $2)', [w.U.D, G2]);
  assert.equal(await status('D', G2), 'finished', 'marking as completed in the current clients finishes it');
});

step('statuses set in the diary: "want" is the backlog; a log with a status moves the game', async () => {
  await as('C');
  await db.query("INSERT INTO game_statuses(game_id, status) VALUES ($1, 'want')", [G0]);
  assert.equal(await inBacklog('C', G0), true, 'the ranking and the current clients see it as backlog');
  await as('C');
  await log(G0, 'private', { status_after: 'playing', played_on: '2026-11-01' });
  assert.equal(await status('C', G0), 'playing');
  assert.equal(await inBacklog('C', G0), false, 'leaving "want" in the diary leaves the backlog');
  await as('C');
  await log(G0, 'private', { status_after: 'finished', played_on: '2026-11-10' });
  await log(G0, 'private', { status_after: 'paused', played_on: '2026-11-05' });
  assert.equal(await status('C', G0), 'finished', 'an older session does not override a newer one');
  await as('C');
  // PostgREST upsert shape: every column in SET.
  await db.query(`INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'completed')
    ON CONFLICT (user_id, game_id) DO UPDATE SET user_id = EXCLUDED.user_id, game_id = EXCLUDED.game_id, status = EXCLUDED.status`, [w.U.C, G0]);
  assert.equal(await status('C', G0), 'completed');
  await as('C');
  assert.match((await attempt("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'want')", [w.U.D, G1])).error?.message || '', /row-level security/);
  assert.match((await attempt("INSERT INTO game_statuses(game_id, status) VALUES ($1, 'bored')", [G1])).error?.constraint || '', /game_statuses_status_check/);
  // Read rule = the library rule: private by default, club co-members after opting in.
  await as('D');
  assert.equal((await rows('SELECT 1 FROM game_statuses WHERE user_id = $1', [w.U.C])).length, 0);
  await as('C');
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U.C]);
  await as('D');
  assert.equal((await rows('SELECT 1 FROM game_statuses WHERE user_id = $1', [w.U.C])).length, 1);
  await as('H');
  assert.equal((await rows('SELECT 1 FROM game_statuses WHERE user_id = $1', [w.U.C])).length, 0, 'not a co-member');
});

step('favorites: ordered highlights (up to five); other favorites are kept without a place', async () => {
  await as('C');
  await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $2)', [w.U.C, G3]);
  assert.deepEqual(await call('set_favorite_games($1)', [[G1, G0]]), [{ game_id: G1, position: 1 }, { game_id: G0, position: 2 }]);
  assert.deepEqual(await call('set_favorite_games($1)', [[G0, G2, G1]]), [{ game_id: G0, position: 1 }, { game_id: G2, position: 2 }, { game_id: G1, position: 3 }]);
  assert.deepEqual(await rows('SELECT position FROM favorite_games WHERE user_id = $1 AND game_id = $2', [w.U.C, G3]), [{ position: null }], 'the legacy favorite stays');
  assert.deepEqual(await call('set_favorite_games($1)', [[G3]]), [{ game_id: G3, position: 1 }]);
  assert.equal((await rows('SELECT 1 FROM favorite_games WHERE user_id = $1', [w.U.C])).length, 4, 'nothing was deleted');
  assert.equal(await failure('set_favorite_games($1)', [[G0, G0]]), 'favorites_limit');
  // Up to five since phase 4 (20261129030000_phase4_profile_showcase.sql).
  assert.equal(await failure('set_favorite_games($1)', [[G0, G1, G2, G3, w.id(900), w.id(901)]]), 'favorites_limit');
  assert.equal(await failure('set_favorite_games($1)', [[w.id(900)]]), 'game_not_found');
  assert.deepEqual(await call('set_favorite_games($1)', [[]]), []);
  await asRoot();
  assert.match((await attempt('UPDATE favorite_games SET position = 6 WHERE user_id = $1', [w.U.C])).error?.constraint || '', /favorite_games_position_range/);
});

step('lists: owner writes, visibility decides who reads, items keep their order', async () => {
  await as('H');
  const list = (await rows<{ id: string }>("INSERT INTO game_lists(title, description, ranked, visibility) VALUES ('Top RPGs', 'Meus preferidos', true, 'followers') RETURNING id"))[0].id;
  await db.query("INSERT INTO game_list_items(list_id, game_id, note) VALUES ($1, $2, 'O melhor'), ($1, $3, NULL), ($1, $4, '  ')", [list, G0, G1, G2]);
  const items = async () => (await rows<{ game_id: string; position: number; note: string | null }>('SELECT game_id, position, note FROM game_list_items WHERE list_id = $1 ORDER BY position', [list]))
    .map(i => [w.GAMES.indexOf(i.game_id), i.position, i.note]);
  assert.deepEqual(await items(), [[0, 1, 'O melhor'], [1, 2, null], [2, 3, null]]);
  await db.query('SELECT reorder_game_list($1, $2)', [list, [G2, G0, G1]]);
  assert.deepEqual((await items()).map(i => i[0]), [2, 0, 1]);
  assert.equal(await failure('reorder_game_list($1, $2)', [list, [G2, G0]]), 'list_reorder_mismatch');
  assert.equal(await failure('reorder_game_list($1, $2)', [list, [G2, G0, G3]]), 'list_reorder_mismatch');
  assert.equal((await attempt('INSERT INTO game_list_items(list_id, game_id, note) VALUES ($1, $2, $3)', [list, G3, 'x'.repeat(501)])).error?.constraint, 'game_list_items_note_limit');
  assert.equal((await attempt("INSERT INTO game_lists(title) VALUES ('   ')")).error?.constraint, 'game_lists_title_limit');
  assert.equal((await attempt('INSERT INTO game_lists(title) VALUES ($1)', ['x'.repeat(121)])).error?.constraint, 'game_lists_title_limit');
  // Readers.
  await as('C');
  // Scoped to this list: the local database may hold other people's public lists (review seed).
  const seen = async () => [(await rows('SELECT 1 FROM game_lists WHERE id = $1', [list])).length, (await rows('SELECT 1 FROM game_list_items WHERE list_id = $1', [list])).length];
  assert.deepEqual(await seen(), [0, 0], 'followers-only, C does not follow');
  assert.equal(await failure('reorder_game_list($1, $2)', [list, [G0, G1, G2]]), 'Action not permitted');
  assert.match((await attempt('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [list, G3])).error?.message || '', /row-level security/);
  await as('H');
  await db.query("UPDATE game_lists SET visibility = 'public' WHERE id = $1", [list]);
  await as('C');
  assert.deepEqual(await seen(), [1, 3]);
  assert.equal((await rows("UPDATE game_lists SET title = 'Invadida' WHERE id = $1 RETURNING 1", [list])).length, 0);
  assert.equal((await rows('DELETE FROM game_list_items WHERE list_id = $1 RETURNING 1', [list])).length, 0);
  await as('H');
  await db.query("UPDATE game_lists SET visibility = 'private' WHERE id = $1", [list]);
  await as('C');
  assert.deepEqual(await seen(), [0, 0], 'items follow their list');
});

step('friend_activity: what the people I follow logged and listed, newest first, nothing private', async () => {
  await as('D');
  await log(G0, 'public', { rating: 9, review: 'Ótimo', liked: true });
  await log(G1, 'followers', { rating: 6 });
  await log(G2, 'private', { rating: 2 });
  const list = (await rows<{ id: string }>("INSERT INTO game_lists(title, visibility, ranked) VALUES ('Zerados em 2026', 'followers', true) RETURNING id"))[0].id;
  await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2), ($1, $3)', [list, G0, G1]);
  await db.query("INSERT INTO game_lists(title, visibility) VALUES ('Rascunho', 'private')");
  await as('H');
  await log(G3, 'public');
  await asRoot();
  await db.query("UPDATE game_logs SET created_at = now() - interval '3 hours' WHERE user_id = $1 AND game_id = $2", [w.U.D, G0]);
  await db.query("UPDATE game_logs SET created_at = now() - interval '2 hours' WHERE user_id = $1 AND game_id = $2", [w.U.D, G1]);
  await db.query("UPDATE game_lists SET created_at = now() - interval '1 hour' WHERE id = $1", [list]);
  await as('C');
  assert.deepEqual((await call<{ items: unknown[]; following_count: number }>('friend_activity()')), { items: [], following_count: 0, next_before: null }, 'following nobody');
  await db.query('SELECT follow_user($1)', [w.U.D]);
  const feed = await call<{ items: Array<Record<string, any>>; next_before: string | null }>('friend_activity()');
  assert.deepEqual(feed.items.map(i => [i.kind, i.user.name, i.kind === 'log' ? w.GAMES.indexOf(i.game.id) : i.list.title]),
    [['list', 'Pessoa D', 'Zerados em 2026'], ['log', 'Pessoa D', 1], ['log', 'Pessoa D', 0]], "H's public log is not here: C does not follow H");
  assert.deepEqual([feed.items[0].list.item_count, feed.items[0].list.covers.length, feed.items[2].log.rating, feed.items[2].log.review], [2, 2, 9, 'Ótimo']);
  const firstPage = await call<{ items: Array<Record<string, any>>; next_before: string }>('friend_activity(NULL, 2)');
  assert.equal(firstPage.items.length, 2);
  const secondPage = await call<{ items: Array<Record<string, any>>; next_before: string | null }>('friend_activity($1, 2)', [firstPage.next_before]);
  assert.deepEqual([secondPage.items.map(i => i.kind), secondPage.next_before], [['log'], null]);
  await as(null);
  assert.match((await failure('friend_activity()')) || '', /permission denied/);
});

step('follow_suggestions: people from my clubs I do not follow yet, never blocked ones', async () => {
  await as('C');
  const names = async () => (await call<Array<{ name: string; shared_clubs: number; follows_me: boolean }>>('follow_suggestions()')).map(s => s.name.slice(-1)).sort().join('');
  assert.equal(await names(), 'ABD', 'active members of my club; not E (banned), G (left) nor strangers');
  await db.query('SELECT follow_user($1)', [w.U.A]);
  assert.equal(await names(), 'BD');
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.C, w.U.B]);
  assert.equal(await names(), 'D');
  await as('D');
  await db.query('SELECT follow_user($1)', [w.U.C]);
  await as('C');
  const [d] = await call<Array<Record<string, any>>>('follow_suggestions()');
  assert.deepEqual([d.id, d.follows_me, d.shared_clubs, d.club_names], [w.U.D, true, 1, ['Clube Fase 2']]);
  await as('F');
  assert.deepEqual(await call('follow_suggestions()'), [], 'no clubs, no suggestions');
});

step('profile_stats: numbers over what the viewer may see', async () => {
  await as('D');
  await log(G0, 'public', { rating: 8, status_after: 'finished', played_on: '2026-03-01', liked: true, review: 'Bom' });
  await log(G1, 'followers', { rating: 6, played_on: '2026-04-01' });
  await log(G2, 'private', { rating: 1, status_after: 'completed', played_on: '2025-12-31' });
  await db.query("INSERT INTO game_lists(title, visibility) VALUES ('Pública', 'public'), ('Privada', 'private')");
  const own = await call<Record<string, any>>('profile_stats($1)', [w.U.D]);
  assert.deepEqual([own.visible, own.is_self, own.logs, own.games_this_year, own.finished, own.lists, own.reviews, own.likes, Number(own.average_rating)],
    [true, true, 3, 2, 2, 2, 1, 1, 5]);
  assert.deepEqual([own.rating_distribution['8'], own.rating_distribution['1'], own.rating_distribution['10']], [1, 1, 0]);
  await as('H');
  const stranger = await call<Record<string, any>>('profile_stats($1)', [w.U.D]);
  assert.deepEqual([stranger.visible, stranger.is_following, stranger.logs, stranger.finished, stranger.lists, Number(stranger.average_rating), stranger.followers],
    [true, false, 1, 1, 1, 8, 0], 'public only');
  await db.query('SELECT follow_user($1)', [w.U.D]);
  const follower = await call<Record<string, any>>('profile_stats($1)', [w.U.D]);
  assert.deepEqual([follower.is_following, follower.follows_me, follower.logs, Number(follower.average_rating), follower.followers, follower.following], [true, false, 2, 7, 1, 0]);
  // Public profiles: numbers for anyone, signed in or not, over the public rows only.
  for (const reader of ['F', null] as const) {
    await as(reader);
    const anyone = await call<Record<string, any>>('profile_stats($1)', [w.U.D]);
    assert.deepEqual([anyone.visible, anyone.logs, anyone.finished, anyone.lists, anyone.followers], [true, 1, 1, 1, 1], `${reader ?? 'anon'}: public only`);
  }
  assert.deepEqual(await call('profile_stats($1)', [w.id(999)]), { user_id: w.id(999), visible: false }, 'unknown id');
  assert.equal(await call('follow_counts($1)', [w.id(999)]), null);
});

step('limits: 100 lists per account, 500 games per list', async () => {
  await as('C');
  await resetLimits();
  await asRoot();
  await db.query("INSERT INTO game_lists(owner_id, title) SELECT $1, 'Lista ' || n FROM generate_series(1, 100) n", [w.U.C]);
  const list = (await rows<{ id: string }>('SELECT id FROM game_lists WHERE owner_id = $1 LIMIT 1', [w.U.C]))[0].id;
  await db.query("INSERT INTO games(id, title) SELECT gen_random_uuid(), 'Lote ' || n FROM generate_series(1, 500) n");
  await db.query("INSERT INTO game_list_items(list_id, game_id) SELECT $1, id FROM games WHERE title LIKE 'Lote %'", [list]);
  await as('C');
  assert.equal((await attempt("INSERT INTO game_lists(title) VALUES ('Mais uma')")).error?.message, 'list_limit_reached');
  assert.equal((await attempt('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [list, G0])).error?.message, 'list_item_limit_reached');
});
