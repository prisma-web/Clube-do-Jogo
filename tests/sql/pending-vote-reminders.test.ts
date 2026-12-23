import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9702);
const db = connect();
const { as, asRoot, asService, attempt, call, step } = helpers(db, w);
const MONTH = '2026-12';
const SLUG = `fase2-${w.CLUB.slice(19, 23)}`;
const EVERYONE = Object.values(w.U);

type Reminder = { user_id: string; pending: number; clubs: number; club_name: string | null; club_slug: string | null };

async function vote(user: UserKey, club: string, games: string[], choice = 'would_play') {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  for (const game of games)
    await db.query('INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, $4, $5)', [club, w.U[user], game, MONTH, choice]);
  await db.query('SET LOCAL session_replication_role = origin');
}

async function reminders(users: string[] = EVERYONE) {
  await asService();
  const list = await call<Reminder[]>('public.pending_vote_reminders($1::uuid[])', [users]);
  await asRoot();
  return list;
}

async function counts() {
  return Object.fromEntries((await reminders()).map(r => [Object.keys(w.U).find(k => w.U[k as UserKey] === r.user_id), r.pending]));
}

async function sameAsHome() {
  const expected: Record<string, number> = {};
  for (const user of Object.keys(w.U) as UserKey[]) {
    await as(user);
    const clubs = await call<Array<{ pending: number }>>('public.my_pending_votes()');
    if (clubs.length) expected[user] = clubs.reduce((sum, club) => sum + club.pending, 0);
  }
  await asRoot();
  assert.deepEqual(await counts(), expected);
  return expected;
}

before(() => setup(db, w));
after(() => teardown(db));

step('counts what the home shows each member in open, secret and revealed voting', async () => {
  assert.deepEqual(await sameAsHome(), {});
  await vote('A', w.CLUB, w.GAMES.slice(0, 3));
  await vote('B', w.CLUB, w.GAMES.slice(0, 1), 'neutral');
  await vote('C', w.CLUB, w.GAMES, 'would_not_play');
  assert.deepEqual(await sameAsHome(), { A: 1, B: 3, D: 4 });
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.CLUB]);
  assert.deepEqual(await sameAsHome(), { A: 1, B: 3, D: 4 });
  await db.query('UPDATE club_settings SET votes_revealed_cycle = $2 WHERE club_id = $1', [w.CLUB, w.CYCLE]);
  assert.deepEqual(await sameAsHome(), {});
});

step('names the club when there is one and adds up when there are more, skipping archived clubs', async () => {
  await db.query("INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [w.OTHER_CLUB, w.U.A]);
  await vote('B', w.CLUB, w.GAMES.slice(0, 2));
  await vote('H', w.OTHER_CLUB, w.GAMES.slice(0, 3));
  assert.deepEqual(await reminders([w.U.A]), [{ user_id: w.U.A, pending: 5, clubs: 2, club_name: null, club_slug: null }]);
  await sameAsHome();
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [w.OTHER_CLUB]);
  assert.deepEqual(await reminders([w.U.A]), [{ user_id: w.U.A, pending: 2, clubs: 1, club_name: 'Clube Fase 2', club_slug: SLUG }]);
});

step('leaves out who turned notifications off and who was not asked about', async () => {
  await vote('A', w.CLUB, w.GAMES.slice(0, 1));
  await db.query('UPDATE account_preferences SET push_enabled = false WHERE user_id = $1', [w.U.B]);
  await db.query('DELETE FROM account_preferences WHERE user_id = $1', [w.U.C]);
  assert.deepEqual(await counts(), { C: 1, D: 1 });
  assert.deepEqual((await reminders([w.U.D])).map(r => r.user_id), [w.U.D]);
  assert.deepEqual(await reminders([]), []);
});

step('answers only the service role', async () => {
  for (const user of ['A', null] as const) {
    await as(user);
    assert.match((await attempt('SELECT public.pending_vote_reminders($1::uuid[])', [EVERYONE])).error?.message ?? '', /permission denied/);
  }
});
