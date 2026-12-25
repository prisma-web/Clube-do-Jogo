import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9527);
const db = connect();
const { as, asRoot, attempt, rows, resetLimits, step } = helpers(db, w);
const NOTE = w.id(701);
const [GAME] = w.GAMES;

before(() => setup(db, w));
after(() => teardown(db));

const addNote = (id: string, owner: string) =>
  attempt('INSERT INTO game_notes(id, user_id, game_id, body, created_at, updated_at) VALUES ($1, $2, $3, $4, now(), now())', [id, owner, GAME, 'minha']);

step('a member cannot create, change or delete a note in the name of another member', async () => {
  await as('C');
  await resetLimits();
  assert.equal((await addNote(NOTE, w.U.C)).error, null);

  await as('D');
  await resetLimits();
  assert.match((await addNote(w.id(702), w.U.C)).error?.message ?? '', /row-level security/);
  await attempt("UPDATE game_notes SET body = 'trocada' WHERE id = $1", [NOTE]);
  await attempt('DELETE FROM game_notes WHERE id = $1', [NOTE]);

  await asRoot();
  assert.deepEqual(await rows('SELECT id, body FROM game_notes WHERE user_id = $1', [w.U.C]), [{ id: NOTE, body: 'minha' }]);
});

const vote = (owner: string) =>
  attempt("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.CLUB, owner, GAME]);
const voters = async () => (await rows<{ user_id: string }>("SELECT user_id FROM votes WHERE club_id = $1 AND vote_month = '2026-12'", [w.CLUB])).map(row => row.user_id);

step('the vote trigger refuses a vote in the name of another member', async () => {
  await as('D');
  await resetLimits();
  assert.equal((await vote(w.U.C)).error?.message, 'Membership required');
  assert.equal((await vote(w.U.D)).error, null);
  await asRoot();
  assert.deepEqual(await voters(), [w.U.D]);
});

step('the vote policy alone refuses a vote in the name of another member', async () => {
  await asRoot();
  await db.query('ALTER TABLE votes DISABLE TRIGGER enforce_club_vote');
  await as('D');
  await resetLimits();
  assert.match((await vote(w.U.C)).error?.message ?? '', /row-level security/);
  assert.equal((await vote(w.U.D)).error, null);
  await asRoot();
  assert.deepEqual(await voters(), [w.U.D]);
});
