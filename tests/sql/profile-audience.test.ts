// Public profiles (supabase/migrations/20261130030000_profile_audience.sql and
// 20261130060000_public_profiles.sql): a profile and its showcase are public to everyone, signed in
// or not; diary rows keep their own visibility; the library keeps its setting; club data stays with
// members. The visitor preview of your own profile gives exactly what a real visitor reads.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/profile-audience.test.ts
// AUDIENCE_REAPPLY=1 re-applies the migrations inside that transaction first (they are idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9501);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const CUSTOM = w.id(250);

before(async () => {
  await setup(db, w);
  if (process.env.AUDIENCE_REAPPLY === '1') {
    for (const name of ['20261130030000_profile_audience.sql', '20261130060000_public_profiles.sql']) {
      const sql = readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
      await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
    }
  }
  // A club custom game of the club (members only).
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const log = async (game: string, visibility: string, extra: { rating?: number; review?: string; status_after?: string } = {}) =>
  (await rows<{ id: string }>(
    'INSERT INTO game_logs(game_id, visibility, rating, review, status_after) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [game, visibility, extra.rating ?? null, extra.review ?? null, extra.status_after ?? null]))[0].id;
const list = async (title: string, visibility: string) =>
  (await rows<{ id: string }>('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [title, visibility]))[0].id;
const ids = (list: Array<{ id: string }>) => list.map((row) => row.id).sort();

/**
 * C (member of the club) writes a log and a list of each visibility (and a public log of the club's
 * custom game), a highlight (G3), a plain favorite (G1), a favorite chosen for the backdrop (G2), a
 * backlog game (G0). H follows C from outside the club; D is in the club and does not follow.
 */
async function owner(library: 'club_members' | 'private') {
  await asRoot();
  await db.query('UPDATE account_preferences SET library_visibility = $2 WHERE user_id = $1', [w.U.C, library]);
  await as('C');
  await resetLimits();
  const logs = {
    public: await log(G0, 'public', { rating: 8, review: 'Pública', status_after: 'finished' }),
    followers: await log(G1, 'followers', { rating: 6, status_after: 'playing' }),
    private: await log(G2, 'private', { rating: 2, review: 'Segredo', status_after: 'finished' }),
    custom: await log(CUSTOM, 'public', { rating: 4 }),
  };
  const lists = { public: await list('Pública', 'public'), followers: await list('Seguidores', 'followers'), private: await list('Privada', 'private') };
  await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2), ($1, $3)', [lists.public, G0, CUSTOM]);
  await db.query('INSERT INTO favorite_games(user_id, game_id, position) VALUES ($1, $2, 1), ($1, $3, NULL), ($1, $4, NULL)', [w.U.C, G3, G1, G2]);
  await db.query('UPDATE profiles SET backdrop_game_ids = $2, backdrop_tone = $3 WHERE id = $1', [w.U.C, [G2], 'teal']);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [w.U.C, G0]);
  await as('H');
  await resetLimits();
  await call('follow_user($1)', [w.U.C]);
  return { logs, lists };
}

/** What a reader really gets of C (null: signed out). Tables the role may not read count as nothing. */
async function realView(reader: UserKey | null) {
  await as(reader);
  const read = async <T extends Record<string, unknown>>(sql: string) => {
    const result = await attempt<T>(sql, [w.U.C]);
    return result.error ? [] : result.rows;
  };
  return {
    card: (await call<{ name: string; backdrop_game_ids: string[]; backdrop_tone: string } | null>('public_profile($1)', [w.U.C]))?.name ?? null,
    favorites: (await read<{ game_id: string }>('SELECT game_id FROM favorite_games WHERE user_id = $1')).map((row) => row.game_id).sort(),
    library: (await read('SELECT 1 FROM backlogs WHERE user_id = $1')).length > 0,
    logs: ids(await read<{ id: string }>('SELECT id FROM game_logs WHERE user_id = $1')),
    lists: ids(await read<{ id: string }>('SELECT id FROM game_lists WHERE owner_id = $1')),
    stats: await call<Record<string, unknown>>('profile_stats($1)', [w.U.C]),
  };
}

/** C's preview of that visitor ("anyone" or "a follower"). */
async function preview(follower: boolean) {
  await as('C');
  const access = await call<{ profile: boolean; library: boolean }>('profile_preview_access($1)', [follower]);
  assert.deepEqual(access, { profile: true, library: false });
  return {
    card: (await call<{ name: string }>('public_profile($1)', [w.U.C])).name,
    favorites: (await rows<{ game_id: string }>('SELECT game_id FROM profile_preview_favorites($1)', [follower])).map((row) => row.game_id).sort(),
    library: false,
    logs: ids(await rows('SELECT id FROM profile_preview_logs($1)', [follower])),
    lists: ids(await rows('SELECT id FROM profile_preview_lists($1)', [follower])),
    stats: await call<Record<string, unknown>>('profile_preview_stats($1)', [follower]),
  };
}

step('anyone, signed in or not, gets the profile, the showcase and the public rows; never more', async () => {
  const { logs, lists } = await owner('private');
  const showcase = [G2, G3].sort();
  for (const reader of [null, 'F', 'D'] as const) {
    const real = await realView(reader);
    const who = reader ?? 'signed out';
    assert.equal(real.card, 'Pessoa C', `${who}: the profile is public`);
    assert.deepEqual(real.favorites, showcase, `${who}: highlight + backdrop favorite, not the plain favorite`);
    assert.equal(real.library, false, `${who}: a private library stays private`);
    assert.ok(!real.logs.includes(logs.private) && !real.logs.includes(logs.followers), `${who}: no private or followers-only log`);
    assert.ok(!real.lists.includes(lists.private) && !real.lists.includes(lists.followers), `${who}: no private or followers-only list`);
  }
  const anon = await realView(null);
  assert.deepEqual(anon.logs, [logs.public], 'signed out: the custom game log of the club is hidden too');
  assert.deepEqual((await realView('D')).logs, [logs.custom, logs.public].sort(), 'a club member sees the club game log');
});

step('the preview gives each audience exactly what that visitor reads', async () => {
  await owner('private');
  // "Qualquer pessoa": signed out, or signed in without following (and outside your clubs).
  for (const reader of [null, 'F'] as const) {
    // The club custom game is club data: neither the visitor nor the preview shows its log.
    assert.deepEqual({ ...(await preview(false)), stats: {} }, { ...(await realView(reader)), stats: {} }, `${reader ?? 'anon'}`);
  }
  // A follower outside the clubs.
  assert.deepEqual({ ...(await preview(true)), stats: {} }, { ...(await realView('H')), stats: {} });
});

step('preview numbers match what the visitor gets (no club data, no library)', async () => {
  await owner('club_members');
  const strip = (stats: Record<string, unknown>) => ({ ...stats, is_self: undefined, follows_me: undefined, user_id: undefined });
  for (const [reader, follower] of [[null, false], ['F', false], ['H', true]] as const) {
    const real = await realView(reader);
    const seen = await preview(follower);
    assert.deepEqual(seen.logs, real.logs, `${reader ?? 'anon'} logs`);
    assert.deepEqual(seen.lists, real.lists, `${reader ?? 'anon'} lists`);
    assert.deepEqual(strip(seen.stats), strip(real.stats), `${reader ?? 'anon'} stats`);
  }
  const anyone = await preview(false);
  assert.equal((anyone.stats as { reviews: number }).reviews, 1, 'the private review is not counted');
  assert.equal((anyone.stats as { rating_distribution: Record<string, number> }).rating_distribution['2'], 0, 'nor the private rating');
});

step('the library keeps its own setting: club members when open, nobody else', async () => {
  await owner('club_members');
  const member = await realView('D');
  assert.equal(member.library, true);
  assert.deepEqual(member.favorites, [G1, G2, G3].sort(), 'an open library shows every favorite to club members');
  for (const reader of [null, 'F', 'H'] as const) {
    const real = await realView(reader);
    assert.equal(real.library, false, `${reader ?? 'anon'}: no library outside the clubs`);
    assert.deepEqual(real.favorites, [G2, G3].sort());
  }
  await as(null);
  for (const table of ['backlogs', 'game_progress', 'completed_games', 'user_platforms', 'game_statuses'])
    assert.match((await attempt(`SELECT 1 FROM ${table} LIMIT 1`)).error?.message || '', /permission denied/, `${table} signed out`);
});

step('profiles cannot be listed; the card is read by id; club data stays with members', async () => {
  await owner('private');
  await as(null);
  assert.match((await attempt('SELECT name FROM profiles')).error?.message || '', /permission denied/, 'signed out: no table access');
  const card = await call<Record<string, unknown>>('public_profile($1)', [w.U.C]);
  assert.deepEqual(Object.keys(card).sort(), ['avatar_crop', 'avatar_url', 'backdrop_framing', 'backdrop_game_ids', 'backdrop_intensity',
    'backdrop_tone', 'bio', 'created_at', 'id', 'name'], 'never the e-mail or anything else');
  assert.equal(await call('public_profile($1)', [w.id(999)]), null);
  for (const table of ['clubs', 'club_memberships', 'club_cycles', 'votes', 'club_comments', 'user_follows', 'account_preferences'])
    assert.match((await attempt(`SELECT 1 FROM ${table} LIMIT 1`)).error?.message || '', /permission denied/, `${table} signed out`);
  assert.deepEqual(await rows('SELECT id FROM games WHERE id = $1', [CUSTOM]), [], 'a club custom game is not readable signed out');
  assert.equal((await rows('SELECT id FROM games WHERE id = $1', [G0])).length, 1, 'a catalog game is');
  assert.match((await attempt('SELECT winner_month FROM games LIMIT 1')).error?.message || '', /permission denied/, 'legacy club column');
  await as('F');
  assert.deepEqual(await rows('SELECT 1 FROM profiles WHERE id = $1', [w.U.D]), [], 'signed in, no relation: the table is not opened (no listing)');
  assert.deepEqual(await rows('SELECT 1 FROM clubs WHERE id = $1', [w.CLUB]), [], 'a non-member sees no club');
  assert.deepEqual(await rows('SELECT 1 FROM club_memberships WHERE user_id = $1', [w.U.C]), [], "nor the person's memberships");
  assert.deepEqual(await rows('SELECT id FROM games WHERE id = $1', [CUSTOM]), []);
});

step('follower and following lists are public, writes are not', async () => {
  await owner('private');
  await as('D');
  await resetLimits();
  await call('follow_user($1)', [w.U.C]);
  for (const reader of [null, 'F'] as const) {
    await as(reader);
    const page = await call<{ people: Array<{ id: string; i_follow: boolean }>; total: number; hidden: number }>('profile_follows($1, $2)', [w.U.C, 'followers']);
    assert.deepEqual(page.people.map((person) => person.id).sort(), [w.U.D, w.U.H].sort(), `${reader ?? 'anon'}`);
    assert.deepEqual([page.total, page.hidden], [2, 0]);
  }
  await as('H');
  assert.deepEqual((await call<{ people: Array<{ id: string }> }>('profile_follows($1, $2)', [w.U.H, 'following'])).people.map((p) => p.id), [w.U.C]);
  assert.equal(await call('profile_follows($1, $2)', [w.id(999), 'followers']), null, 'unknown id');
  assert.match((await failure('profile_follows($1, $2)', [w.U.C, 'sideways'])) || '', /Invalid direction/);
  await as(null);
  assert.match((await failure('follow_user($1)', [w.U.C])) || '', /permission denied/, 'following needs an account');
  assert.match((await attempt("INSERT INTO game_lists(owner_id, title) VALUES ($1, 'x')", [w.U.C])).error?.message || '', /permission denied/);
  for (const fn of ['profile_preview_logs(true)', 'profile_preview_lists(true)', 'profile_preview_stats(true)', 'profile_preview_access(true)', 'profile_preview_favorites(true)'])
    assert.match((await failure(fn)) || '', /permission denied/, `${fn} needs your session`);
});

step('preview functions only ever read your own rows', async () => {
  await owner('club_members');
  await as('D');
  assert.deepEqual(await rows('SELECT id FROM profile_preview_logs(true)'), []);
  assert.deepEqual(await rows('SELECT game_id FROM profile_preview_favorites(true)'), []);
  assert.equal((await call<{ logs: number }>('profile_preview_stats(true)')).logs, 0, "D's preview counts D's rows, never C's");
});

step('audience_sees_diary is the RLS rule', async () => {
  const table = await rows<{ v: string; f: boolean; seen: boolean }>(
    `SELECT v, f, audience_sees_diary(v, f) AS seen FROM unnest(ARRAY['public', 'followers', 'private']) v, unnest(ARRAY[false, true]) f ORDER BY 1, 2`);
  assert.deepEqual(table.map((row) => `${row.v}:${row.f}:${row.seen}`), [
    'followers:false:false', 'followers:true:true', 'private:false:false', 'private:true:false', 'public:false:true', 'public:true:true',
  ]);
});
