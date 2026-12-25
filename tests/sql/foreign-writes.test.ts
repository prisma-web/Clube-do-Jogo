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

step('a member cannot vote in the name of another member', async () => {
  const vote = (owner: string) =>
    attempt("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.CLUB, owner, GAME]);
  await as('D');
  await resetLimits();
  const refused = await vote(w.U.C);
  assert.equal(refused.error?.code, '42501', refused.error?.message);
  await asRoot();
  assert.deepEqual(await rows('SELECT 1 FROM votes WHERE user_id = $1', [w.U.C]), []);
});
