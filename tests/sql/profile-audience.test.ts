// Profiles seen by others (supabase/migrations/20261130030000_profile_audience.sql): the visitor
// preview of your own profile must give exactly what a real visitor of each kind reads through RLS,
// never a private row; profile_follows lists followers/following without naming anyone the reader
// may not see.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/profile-audience.test.ts
// AUDIENCE_REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9501);
const db = connect();
const { as, asRoot, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;

before(async () => {
  await setup(db, w);
  if (process.env.AUDIENCE_REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261130030000_profile_audience.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
});
after(() => teardown(db));

const log = async (game: string, visibility: string, extra: { rating?: number; review?: string; status_after?: string; liked?: boolean } = {}) =>
  (await rows<{ id: string }>(
    `INSERT INTO game_logs(game_id, visibility, rating, review, status_after, liked) VALUES ($1, $2, $3, $4, $5, coalesce($6, false)) RETURNING id`,
    [game, visibility, extra.rating ?? null, extra.review ?? null, extra.status_after ?? null, extra.liked ?? null]))[0].id;
const list = async (title: string, visibility: string) =>
  (await rows<{ id: string }>('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [title, visibility]))[0].id;
const ids = (list: Array<{ id: string }>) => list.map((row) => row.id).sort();

/**
 * C (member of the club) writes one log and one list of each visibility, sets a status and a favorite.
 * Visitors: F (stranger), H (other club, follows C), D (co-member, does not follow), B (co-member, follows).
 */
async function owner(library: 'club_members' | 'private', publicContent = true) {
  await asRoot();
  await db.query('UPDATE account_preferences SET library_visibility = $2 WHERE user_id = $1', [w.U.C, library]);
  await as('C');
  await resetLimits();
  const logs = {
    public: publicContent ? await log(G0, 'public', { rating: 8, review: 'Pública', status_after: 'finished', liked: true }) : null,
    followers: await log(G1, 'followers', { rating: 6, status_after: 'playing' }),
    private: await log(G2, 'private', { rating: 2, review: 'Segredo', status_after: 'finished' }),
  };
  const lists = {
    public: publicContent ? await list('Pública', 'public') : null,
    followers: await list('Seguidores', 'followers'),
    private: await list('Privada', 'private'),
  };
  await db.query("INSERT INTO game_statuses(game_id, status) VALUES ($1, 'completed') ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'completed'", [G3]);
  await db.query('INSERT INTO favorite_games(user_id, game_id, position) VALUES ($1, $2, 1)', [w.U.C, G3]);
  for (const follower of ['H', 'B'] as UserKey[]) {
    await as(follower);
    await resetLimits();
    if (publicContent || follower === 'B') await call('follow_user($1)', [w.U.C]);
  }
  return { logs, lists };
}

const audiences: Array<{ visitor: UserKey; follower: boolean; member: boolean; label: string }> = [
  { visitor: 'F', follower: false, member: false, label: 'anyone (no club in common, not following)' },
  { visitor: 'H', follower: true, member: false, label: 'a follower outside your clubs' },
  { visitor: 'D', follower: false, member: true, label: 'a club member who does not follow' },
  { visitor: 'B', follower: true, member: true, label: 'a club member who follows' },
];

/** What `visitor` really reads of C, through RLS and the existing RPCs. */
async function realView(visitor: UserKey) {
  await as(visitor);
  return {
    profile: (await rows('SELECT 1 FROM profiles WHERE id = $1', [w.U.C])).length === 1,
    library: (await rows('SELECT 1 FROM favorite_games WHERE user_id = $1', [w.U.C])).length > 0,
    logs: ids(await rows('SELECT id FROM game_logs WHERE user_id = $1', [w.U.C])),
    lists: ids(await rows('SELECT id FROM game_lists WHERE owner_id = $1', [w.U.C])),
    stats: await call<Record<string, unknown>>('profile_stats($1)', [w.U.C]),
  };
}

/** What C's preview says that visitor reads. */
async function preview(follower: boolean, member: boolean) {
  await as('C');
  const access = await call<{ profile: boolean; library: boolean }>('profile_preview_access($1, $2)', [follower, member]);
  return {
    profile: access.profile,
    library: access.library,
    logs: ids(await rows('SELECT id FROM profile_preview_logs($1)', [follower])),
    lists: ids(await rows('SELECT id FROM profile_preview_lists($1)', [follower])),
    stats: await call<Record<string, unknown>>('profile_preview_stats($1, $2)', [follower, member]),
  };
}

step('the preview gives each audience exactly what that visitor reads (library open to clubs)', async () => {
  const { logs } = await owner('club_members');
  for (const audience of audiences) {
    const real = await realView(audience.visitor);
    const seen = await preview(audience.follower, audience.member);
    assert.deepEqual(seen, real, audience.label);
    assert.ok(!seen.logs.includes(logs.private!), `${audience.label}: never the private log`);
  }
  // Spot checks of the expected values, so the equality above is not two empty answers.
  const anyone = await preview(false, false);
  assert.deepEqual(anyone.logs, [logs.public!]);
  assert.equal(anyone.library, false);
  assert.equal((anyone.stats as { reviews: number }).reviews, 1, 'the private review is not counted');
  assert.equal((anyone.stats as { finished: number }).finished, 1, 'only the public log finishes a game for anyone');
  const close = await preview(true, true);
  assert.deepEqual(close.logs, [logs.public!, logs.followers!].sort());
  assert.equal(close.library, true);
  // The statuses are the library's (every log's status_after lands there, as RLS already shows co-members).
  assert.equal((close.stats as { finished: number }).finished, 3, 'a club member with the library also counts the statuses');
  assert.deepEqual((close.stats as { rating_distribution: Record<string, number> }).rating_distribution['2'], 0, 'the private rating is not in the histogram');
});

step('a private library stays private in the preview', async () => {
  await owner('private');
  for (const audience of audiences) assert.deepEqual(await preview(audience.follower, audience.member), await realView(audience.visitor), audience.label);
  assert.equal((await preview(true, true)).library, false);
});

step('without public content, anyone outside your clubs does not find the profile', async () => {
  await owner('club_members', false);
  const real = await realView('F');
  const seen = await preview(false, false);
  assert.equal(real.profile, false);
  assert.deepEqual(seen, real);
  assert.deepEqual(seen.stats, { user_id: w.U.C, visible: false });
  assert.deepEqual(seen.logs, [], 'and no row leaks through the log function either');
});

step('preview functions only ever read your own rows and need a session', async () => {
  await owner('club_members');
  await as('D');
  assert.deepEqual(await rows('SELECT id FROM profile_preview_logs(true)'), [], 'D has no logs of their own');
  assert.equal((await call<{ visible: boolean }>('profile_preview_stats(true, true)')).visible, true);
  assert.equal((await call<{ logs: number }>('profile_preview_stats(true, true)')).logs, 0, "D's preview counts D's rows, never C's");
  await as(null);
  for (const fn of ['profile_preview_logs(true)', 'profile_preview_lists(true)', 'profile_preview_stats(true, true)', 'profile_preview_access(true, true)'])
    assert.match((await failure(fn)) || '', /permission denied/, fn);
});

step('audience_sees_diary is the RLS rule', async () => {
  const table = await rows<{ v: string; f: boolean; seen: boolean }>(
    `SELECT v, f, audience_sees_diary(v, f) AS seen FROM unnest(ARRAY['public', 'followers', 'private']) v, unnest(ARRAY[false, true]) f ORDER BY 1, 2`);
  assert.deepEqual(table.map((row) => `${row.v}:${row.f}:${row.seen}`), [
    'followers:false:false', 'followers:true:true', 'private:false:false', 'private:true:false', 'public:false:true', 'public:true:true',
  ]);
});

step('profile_follows names only people the reader may see; the rest are counted', async () => {
  await owner('club_members');
  // Followers of C: H (other club, no public content yet) and B (co-member).
  await as('D');
  let page = await call<{ people: Array<{ id: string; i_follow: boolean }>; total: number; hidden: number }>('profile_follows($1, $2)', [w.U.C, 'followers']);
  assert.deepEqual(page.people.map((person) => person.id), [w.U.B], 'D sees B (same club), not H');
  assert.equal(page.total, 2);
  assert.equal(page.hidden, 1);
  await as('H');
  await log(G0, 'public');
  await as('D');
  page = await call('profile_follows($1, $2)', [w.U.C, 'followers']);
  assert.deepEqual(page.people.map((person) => person.id).sort(), [w.U.B, w.U.H].sort(), 'H has public content now');
  // Every named person passes can_view_profile for the reader, and nobody else does.
  for (const person of page.people) assert.equal(await call('can_view_profile($1)', [person.id]), true);
  // C's following, read by B.
  await as('C');
  await resetLimits();
  await call('follow_user($1)', [w.U.D]);
  await as('B');
  page = await call('profile_follows($1, $2)', [w.U.C, 'following']);
  assert.deepEqual(page.people.map((person) => person.id), [w.U.D]);
  // A blocked person disappears from the list of the reader who blocked them.
  await as('D');
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.D, w.U.H]);
  page = await call('profile_follows($1, $2)', [w.U.C, 'followers']);
  assert.deepEqual(page.people.map((person) => person.id), [w.U.B]);
  assert.equal(page.hidden, 1);
});

step('profile_follows: nothing for a profile the reader may not see', async () => {
  await as('F');
  assert.equal(await call('profile_follows($1, $2)', [w.U.D, 'followers']), null, 'D has no public content and shares nothing with F');
  assert.match((await failure('profile_follows($1, $2)', [w.U.D, 'sideways'])) || '', /Invalid direction/);
  await as(null);
  assert.match((await failure('profile_follows($1, $2)', [w.U.D, 'followers'])) || '', /permission denied/);
});
