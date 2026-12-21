import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { connect, DB_URL, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9801);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;

interface Log {
  id: string;
  game_id: string;
  status_after: string | null;
  started_on: string | null;
  started_precision: string | null;
  played_on: string;
  ended_precision: string | null;
  rating: number | null;
  review: string | null;
  visibility: string;
  feed_at: string | null;
}
interface Answer { status: string | null; logs: Log[]; undo: { id: string; game_id: string } | null }

const signIn = async (key: UserKey) => {
  await as(key);
  await resetLimits();
};
const save = (game: string, registro: Record<string, unknown>, expected: string | null = null) =>
  call<Answer>('save_registro($1, $2, $3)', [game, JSON.stringify(registro), expected]);
const start = (game: string, id = randomUUID() as string) => save(game, { id, status_after: 'playing', started_on: '2026-11-12', started_precision: 'day' });
const undo = (answer: Answer) => call<Answer>('undo_registro($1)', [JSON.stringify(answer.undo)]);
const setStatus = async (game: string, status: string) =>
  void await db.query(`INSERT INTO game_statuses(user_id, game_id, status) VALUES (auth.uid(), $1, $2)
    ON CONFLICT (user_id, game_id) DO UPDATE SET user_id = EXCLUDED.user_id, game_id = EXCLUDED.game_id, status = EXCLUDED.status`, [game, status]);
const clearStatus = (game: string) => db.query('DELETE FROM game_statuses WHERE user_id = auth.uid() AND game_id = $1', [game]);
const oldLog = async (game: string, fields: { played_on: string; status_after?: string | null; rating?: number | null; review?: string | null; replay?: boolean; visibility?: string }) =>
  (await rows<{ id: string }>(`INSERT INTO game_logs(id, user_id, game_id, created_at, played_on, status_after, rating, review, replay, visibility)
     VALUES (gen_random_uuid(), auth.uid(), $1, now(), $2, $3, $4, $5, $6, $7) RETURNING id`,
  [game, fields.played_on, fields.status_after ?? null, fields.rating ?? null, fields.review ?? null, fields.replay ?? false, fields.visibility ?? 'followers']))[0].id;

async function inspect<T>(body: () => Promise<T>): Promise<T> {
  const role = (await db.query('SELECT current_user AS u')).rows[0].u as string;
  await db.query('RESET ROLE');
  try {
    return await body();
  } finally {
    if (role !== 'postgres') await db.query(`SET LOCAL ROLE ${role}`);
  }
}
const logs = (key: UserKey, game: string) => inspect(() => rows<Log>(
  `SELECT id, status_after, started_on::text, started_precision, played_on::text, ended_precision, rating, review, visibility, feed_at::text
   FROM game_logs WHERE user_id = $1 AND game_id = $2 ORDER BY status_after IN ('playing', 'paused') DESC NULLS LAST, played_on DESC, created_at DESC`, [w.U[key], game]));
const shape = async (key: UserKey, game: string) => (await logs(key, game)).map((log) => [
  log.status_after,
  log.started_on && `${log.started_on}/${log.started_precision}`,
  log.ended_precision && `${log.played_on}/${log.ended_precision}`,
  log.rating,
]);
const status = (key: UserKey, game: string) => inspect(async () =>
  (await rows<{ status: string }>('SELECT status FROM game_statuses WHERE user_id = $1 AND game_id = $2', [w.U[key], game]))[0]?.status ?? null);
const progress = (key: UserKey, game: string) => inspect(async () =>
  (await rows<{ status: string; rating: number | null }>('SELECT status, rating::float8 AS rating FROM game_progress WHERE user_id = $1 AND game_id = $2', [w.U[key], game]))[0] ?? null);
const snapshot = (key: UserKey, game: string) => inspect(() => call('private.game_snapshot($1, $2)', [w.U[key], game]));
const orphans = () => inspect(async () => (await rows(`SELECT s.user_id, s.game_id, s.status FROM game_statuses s WHERE s.status <> 'want' AND s.user_id = ANY ($1)
  AND NOT EXISTS (SELECT 1 FROM game_logs l WHERE l.user_id = s.user_id AND l.game_id = s.game_id AND l.status_after = s.status)`, [Object.values(w.U)])).length);
const age = (key: UserKey) => inspect(async () => {
  await db.query("SELECT set_config('clube.registro', 'restore', true)");
  await db.query("UPDATE game_logs SET updated_at = updated_at - interval '1 day', created_at = created_at - interval '1 day' WHERE user_id = $1", [w.U[key]]);
  await db.query("SELECT set_config('clube.registro', '', true)");
});
const today = async () => (await inspect(() => call<string>('private.local_today()::text')));

before(() => setup(db, w));
after(() => teardown(db));

step('a playthrough from start to 100% is one registro, and the status is its result', async () => {
  await signIn('C');
  await db.query("UPDATE account_preferences SET diary_visibility = 'followers' WHERE user_id = auth.uid()");
  await setStatus(G1, 'want');
  const id = randomUUID();
  const started = await start(G1, id);
  assert.deepEqual([started.status, started.logs.length, started.logs[0].visibility, started.logs[0].feed_at], ['playing', 1, 'followers', null]);
  assert.deepEqual(await inspect(() => rows('SELECT 1 FROM backlogs WHERE user_id = $1', [w.U.C])), []);
  assert.equal((await save(G1, { id, status_after: 'paused' }, 'playing')).status, 'paused');
  assert.equal((await save(G1, { id, status_after: 'playing' }, 'paused')).status, 'playing');
  const finished = await save(G1, { id, status_after: 'finished', played_on: '2026-12-01', ended_precision: 'day', rating: 9, review: 'O final me pegou.', visibility: 'public' });
  assert.equal(finished.status, 'finished');
  assert.ok(finished.logs[0].feed_at);
  assert.equal((await save(G1, { id, status_after: 'completed' }, 'finished')).status, 'completed');
  assert.deepEqual(await shape('C', G1), [['completed', '2026-11-12/day', '2026-12-01/day', 9]]);
  assert.equal(await orphans(), 0);
});

step('double taps and a second device do not duplicate or undo what happened', async () => {
  await signIn('C');
  const first = await start(G1);
  const again = await start(G1);
  assert.deepEqual([again.undo, again.logs.map((log) => log.id)], [null, first.logs.map((log) => log.id)]);
  const id = first.logs[0].id;
  await save(G1, { id, status_after: 'paused' }, 'playing');
  assert.equal((await save(G1, { id, status_after: 'paused' }, 'playing')).undo, null);
  await save(G1, { id, status_after: 'finished', played_on: '2026-12-01', ended_precision: 'day' });
  assert.equal(await failure('save_registro($1, $2, $3)', [G1, JSON.stringify({ id, status_after: 'playing' }), 'paused']), 'registro_changed');
  const form = { id, status_after: 'finished', played_on: '2026-12-01', ended_precision: 'day', rating: 8, visibility: 'public' };
  assert.equal((await save(G1, form, 'playing')).logs[0].rating, 8, 'a form opened before another device finished the game is not lost');
  assert.equal((await save(G1, form, 'playing')).undo, null, 'the same form twice');
  const past = { id: randomUUID(), status_after: 'finished', ended_precision: null };
  await save(G2, past);
  assert.equal((await save(G2, past)).logs.length, 1, 'saving the same form twice');
  assert.equal((await call<Answer>('delete_registro($1, $2)', [G2, past.id])).status, null);
  assert.deepEqual(await call('delete_registro($1, $2)', [G2, past.id]), { status: null, logs: [], undo: null });
});

step('two connections starting the same game at once leave one registro', async () => {
  const other = world(9802);
  const clients = [new pg.Client({ connectionString: DB_URL }), new pg.Client({ connectionString: DB_URL })];
  const game = other.GAMES[0];
  const admin = new pg.Client({ connectionString: DB_URL });
  await admin.connect();
  const clean = async () => {
    await admin.query('DELETE FROM auth.users WHERE id = $1', [other.U.A]);
    await admin.query('DELETE FROM games WHERE id = $1', [game]);
  };
  try {
    await clean();
    await admin.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, 'registros-a@phase2.test', 'authenticated', 'authenticated')", [other.U.A]);
    await admin.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [other.SESSION.A, other.U.A]);
    await admin.query("INSERT INTO games(id, title) VALUES ($1, 'Jogo de dois aparelhos')", [game]);
    const answers = await Promise.all(clients.map(async (client) => {
      await client.connect();
      await client.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: other.U.A, role: 'authenticated', session_id: other.SESSION.A, aal: 'aal1' })]);
      await client.query('SET ROLE authenticated');
      const { rows: [row] } = await client.query<{ answer: Answer }>('SELECT save_registro($1, $2) AS answer', [game, JSON.stringify({ id: randomUUID(), status_after: 'playing' })]);
      return row.answer;
    }));
    assert.deepEqual(answers.map((answer) => answer.logs.length), [1, 1]);
    assert.equal(answers[0].logs[0].id, answers[1].logs[0].id);
    await admin.query('DELETE FROM auth.users WHERE id = $1', [other.U.A]);
    assert.equal((await admin.query('SELECT 1 FROM game_statuses WHERE user_id = $1', [other.U.A])).rowCount, 0, 'deleting the account works');
  } finally {
    await clean();
    await Promise.all([admin, ...clients].map((client) => client.end()));
  }
});

step('every change can be undone exactly, the club and a deleted registro included', async () => {
  await signIn('C');
  await setStatus(G0, 'want');
  const steps: Array<() => Promise<Answer>> = [];
  const id = randomUUID();
  steps.push(
    () => start(G0, id),
    () => save(G0, { id, status_after: 'paused' }, 'playing'),
    () => save(G0, { id, status_after: 'abandoned', ended_precision: null, review: 'Cansei.' }),
    () => save(G0, { id, status_after: 'playing' }, 'abandoned'),
    () => save(G0, { id, status_after: 'finished', played_on: '2026-12-01', ended_precision: 'month', rating: 7 }),
    () => save(G0, { id: randomUUID(), status_after: 'playing' }),
    () => call<Answer>('delete_registro($1, $2)', [G0, id]),
  );
  for (const [index, change] of steps.entries()) {
    const was = await snapshot('C', G0);
    const answer = await change();
    assert.ok(answer.undo, `step ${index}`);
    const became = await snapshot('C', G0);
    await undo(answer);
    assert.deepEqual(await snapshot('C', G0), was, `step ${index} undone`);
    assert.equal((await undo(answer)).undo, null, 'a second tap on undo changes nothing');
    const redone = await change();
    assert.equal(redone.status, answer.status);
    assert.equal(JSON.stringify(became).length > 0, true);
  }
  const stale = await save(G1, { id: randomUUID(), status_after: 'playing' });
  await save(G1, { id: stale.logs[0].id, status_after: 'paused' });
  assert.equal(await failure('undo_registro($1)', [JSON.stringify(stale.undo)]), 'registro_changed');
});

step('undo restores what the server saw before the change, whatever the caller sends', async () => {
  await signIn('C');
  const was = await snapshot('C', G0);
  const ranked = await progress('C', G0);
  const answer = await save(G0, { id: randomUUID(), status_after: 'finished', ended_precision: null, rating: 6 });
  assert.ok(answer.undo);
  const future = '2099-01-01T00:00:00+00:00';
  const became = await snapshot('C', G0) as { logs: object[]; progress: object[] };
  const forged = {
    ...became,
    logs: became.logs.map((log) => ({ ...log, created_at: future, feed_at: future, played_on: '2099-01-01', rating: 10 })),
    progress: became.progress.map((row) => ({ ...row, rating: 10 })),
  };
  await call('undo_registro($1)', [JSON.stringify({ ...answer.undo, before: forged, after: became })]);
  assert.deepEqual(await snapshot('C', G0), was, 'the dates and the rating come from the server, not the request');
  assert.deepEqual(await progress('C', G0), ranked, 'the ranking of the open cycle is untouched');
  assert.deepEqual(Object.keys(answer.undo).sort(), ['game_id', 'id'], 'the client gets an opaque token, not the snapshot');
  const again = await save(G0, { id: randomUUID(), status_after: 'finished', ended_precision: null, rating: 6 });
  assert.equal(await failure('undo_registro($1)', [JSON.stringify({ game_id: G0, before: forged, after: await snapshot('C', G0) })]), 'registro_changed',
    'a token without a server id restores nothing');
  assert.equal(await failure('undo_registro($1)', [JSON.stringify({ ...again.undo, id: randomUUID() })]), 'registro_changed');
  await undo(again);
  assert.deepEqual(await snapshot('C', G0), was);
});

step('undo only ever writes the rows of whoever calls it', async () => {
  await signIn('C');
  const { logs: [{ id: started }] } = await start(G1);
  const answer = await save(G1, { id: started, status_after: 'paused' });
  const forged = JSON.parse(JSON.stringify(answer.undo).replaceAll(w.U.C, w.U.D)) as Answer['undo'];
  await signIn('D');
  assert.equal(await failure('undo_registro($1)', [JSON.stringify(answer.undo)]), 'registro_changed');
  assert.equal(await failure('save_registro($1, $2)', [G1, JSON.stringify({ id: answer.logs[0].id, status_after: 'finished' })]), 'Action not permitted');
  assert.equal(await failure('undo_registro($1)', [JSON.stringify({ ...forged, after: await snapshot('D', G1), before: { logs: answer.logs, statuses: [], backlogs: [], progress: [] } })])
    !== null, true, 'the registro of another person cannot be taken over');
  assert.equal((await logs('C', G1)).length, 1);
  assert.match((await attempt('SELECT * FROM private.registro_undos')).error?.message ?? '', /permission denied/, 'the saved snapshots stay on the server');
  await as(null);
  for (const sql of ['save_registro($1, $2)', 'delete_registro($1, $2)'])
    assert.match((await failure(sql, [G1, sql.startsWith('save') ? '{}' : w.id(1)])) || '', /permission denied/);
});

step('deleting the latest registro returns the previous result, then none', async () => {
  await signIn('C');
  const first = randomUUID();
  const second = randomUUID();
  await save(G1, { id: first, status_after: 'abandoned', played_on: '2024-03-01', ended_precision: 'day', rating: 4 });
  await save(G1, { id: second, status_after: 'finished', played_on: '2026-10-01', ended_precision: 'day', rating: 9 });
  assert.equal((await call<Answer>('delete_registro($1, $2)', [G1, second])).status, 'abandoned');
  assert.equal((await call<Answer>('delete_registro($1, $2)', [G1, first])).status, null);
  assert.equal(await status('C', G1), null);
});

step('dates: partial, unknown, future and an end before the start', async () => {
  await signIn('C');
  const id = randomUUID();
  await start(G1, id);
  await save(G1, { id, status_after: 'finished', played_on: '2025-01-01', ended_precision: 'year' });
  assert.deepEqual(await shape('C', G1), [['finished', null, '2025-01-01/year', null]], 'an end before the start leaves the start undated');
  await save(G1, { id, started_on: '2026-03-10', started_precision: 'day', played_on: '2026-01-01', ended_precision: 'year' });
  assert.deepEqual((await logs('C', G1)).map((log) => [log.started_on, log.played_on]), [['2026-03-10', '2026-03-10']], 'a year sorts after the start inside it');
  await save(G1, { id, ended_precision: null });
  assert.deepEqual((await logs('C', G1)).map((log) => [log.ended_precision, log.played_on]), [[null, '2026-03-10']]);
  const forgotten = randomUUID();
  await save(G1, { id: forgotten, status_after: 'abandoned', ended_precision: null });
  assert.deepEqual((await logs('C', G1)).map((log) => log.played_on), ['2026-03-10', '1900-01-01'], 'old apps get a date, and it comes last');
  assert.equal(await status('C', G1), 'finished', 'an undated registro added later does not change the status');
  await save(G1, { id, started_on: '2026-03-20', started_precision: 'month', played_on: '2026-03-10', ended_precision: 'day' });
  assert.deepEqual((await logs('C', G1)).map((log) => [log.started_on, log.played_on])[0], ['2026-03-01', '2026-03-10'], 'a month contains the days in it');
  assert.equal(await failure('save_registro($1, $2)', [G1, JSON.stringify({ id, started_on: '2999-01-01', started_precision: 'day' })]), 'log_date_future');
  const playing = randomUUID();
  await save(G1, { id: playing, status_after: 'playing' });
  await save(G1, { id: randomUUID(), status_after: 'finished', played_on: await today(), ended_precision: 'day' });
  assert.equal(await status('C', G1), 'playing', 'adding a past one does not end the current one');
});

step('installed apps setting a status directly always end up with a registro', async () => {
  await signIn('C');
  for (const next of ['playing', 'paused', 'finished', 'completed', 'abandoned', 'playing', 'finished']) {
    await setStatus(G1, next);
    assert.equal(await status('C', G1), next);
    assert.equal(await orphans(), 0, next);
  }
  assert.equal((await logs('C', G1)).length, 1, 'one playthrough');
  assert.deepEqual((await logs('C', G1)).map((log) => [log.visibility, log.feed_at]), [['private', null]]);
  await age('C');
  await setStatus(G1, 'playing');
  assert.deepEqual((await shape('C', G1)).map(([result]) => result), ['playing', 'finished'], 'playing a finished game is another time');
  await setStatus(G1, 'finished');
  assert.deepEqual((await shape('C', G1)).map(([result]) => result), ['finished'], 'their "undo" writes the previous status back');
  await clearStatus(G1);
  assert.deepEqual([await status('C', G1), (await logs('C', G1)).length], [null, 0]);
  await setStatus(G1, 'finished');
  await setStatus(G1, 'want');
  assert.deepEqual([await status('C', G1), (await logs('C', G1)).length], ['want', 0]);
  await save(G2, { id: randomUUID(), status_after: 'finished', ended_precision: null, review: 'Fica.' });
  await clearStatus(G2);
  assert.deepEqual([await status('C', G2), (await logs('C', G2)).length], ['finished', 1], 'what the person wrote stays, and so does its result');
});

step('a visibility nobody chose is marked until somebody chooses one', async () => {
  await signIn('C');
  const marked = async () => (await rows<{ implied: boolean }>('SELECT implied FROM game_logs WHERE user_id = auth.uid() AND game_id = $1', [G1]))[0].implied;
  await setStatus(G1, 'playing');
  assert.equal(await marked(), true);
  const [{ id }] = await logs('C', G1);
  await save(G1, { id, status_after: 'paused' }, 'playing');
  assert.equal(await marked(), true);
  await save(G1, { id, status_after: 'finished', ended_precision: null, visibility: 'public' }, 'paused');
  assert.equal(await marked(), false);
});

step('a member inserting a log directly cannot choose when it was created', async () => {
  await signIn('C');
  const id = (await rows<{ id: string }>(`INSERT INTO game_logs(id, user_id, game_id, created_at, played_on, status_after)
     VALUES (gen_random_uuid(), auth.uid(), $1, '2099-01-01', $2, 'finished') RETURNING id`, [G3, await today()]))[0].id;
  const [{ created }] = await inspect(() => rows<{ created: boolean }>('SELECT created_at > now() - interval \'1 minute\' AND created_at <= now() AS created FROM game_logs WHERE id = $1', [id]));
  assert.equal(created, true);
  await call('delete_registro($1, $2)', [G3, id]);
});

step('installed apps inserting a log complete the current registro instead of doubling it', async () => {
  await signIn('C');
  await start(G1);
  await oldLog(G1, { played_on: '2026-11-30', status_after: 'finished', rating: 8 });
  assert.deepEqual(await shape('C', G1), [['finished', '2026-11-12/day', '2026-11-30/day', 8]]);
  await setStatus(G2, 'finished');
  const kept = await oldLog(G2, { played_on: '2026-11-20', rating: 7 });
  assert.deepEqual(await shape('C', G2), [['finished', null, '2026-11-20/day', 7]]);
  await oldLog(G2, { played_on: '2026-11-25', status_after: 'finished', rating: 9, replay: true });
  assert.equal((await logs('C', G2)).length, 2, 'what the person wrote is never absorbed');
  await db.query("UPDATE game_logs SET played_on = '2026-11-28', status_after = 'completed' WHERE id = $1", [kept]);
  assert.equal(await status('C', G2), 'completed');
  await oldLog(G3, { played_on: '2026-11-01', status_after: 'playing', rating: 6 });
  await oldLog(G3, { played_on: '2026-11-10', status_after: 'finished', rating: 8 });
  assert.deepEqual(await shape('C', G3), [['finished', null, '2026-11-10/day', 8], [null, '2026-11-01/day', '2026-11-01/day', 6]]);
  await db.query('UPDATE game_logs SET played_on = played_on, status_after = status_after WHERE user_id = auth.uid()');
  assert.equal(await orphans(), 0);
});

step('the club and the library create registros too, and one rating serves both', async () => {
  await signIn('C');
  await db.query("INSERT INTO game_progress(user_id, game_id, status, rating) VALUES (auth.uid(), $1, 'finished', 8.7)", [G0]);
  assert.deepEqual(await shape('C', G0), [['finished', null, null, 9]]);
  assert.deepEqual(await progress('C', G0), { status: 'finished', rating: 8.7 }, 'the stored value stays');
  const [{ id }] = await logs('C', G0);
  await save(G0, { id, played_on: '2026-11-20', ended_precision: 'day' });
  assert.equal((await progress('C', G0))?.rating, 8.7, 'editing anything else does not round it');
  await save(G0, { id, rating: 6 });
  assert.equal((await progress('C', G0))?.rating, 6);
  await db.query('INSERT INTO completed_games(user_id, game_id) VALUES (auth.uid(), $1)', [G2]);
  assert.deepEqual(await shape('C', G2), [['finished', null, null, null]]);
  assert.equal(await orphans(), 0);
  const removed = await call<Answer>('delete_registro($1, $2)', [G0, id]);
  assert.deepEqual(await progress('C', G0), { status: 'not_started', rating: null });
  await undo(removed);
  assert.deepEqual(await progress('C', G0), { status: 'finished', rating: 6 });
});

step('two clubs with the game open get the rating; a closed period keeps its own', async () => {
  await asRoot();
  await db.query("INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [w.OTHER_CLUB, w.U.C]);
  await signIn('C');
  const id = randomUUID();
  await save(G0, { id, status_after: 'finished', ended_precision: null, rating: 8 });
  await asRoot();
  await db.query("SELECT freeze_scoped_cycle($1, '2026-11', '2026-12')", [w.CLUB]);
  await db.query("UPDATE club_cycles SET status = 'closed', closed_at = now() WHERE id = $1", [w.CYCLE]);
  await signIn('C');
  await save(G0, { id, rating: 5 });
  assert.equal((await progress('C', G0))?.rating, 5, 'the club that is still open');
  await call('delete_registro($1, $2)', [G0, id]);
  const frozen = await inspect(() => rows('SELECT status, rating::float8 AS rating FROM cycle_progress_snapshots WHERE club_id = $1 AND user_id = $2', [w.CLUB, w.U.C]));
  assert.deepEqual(frozen, [{ status: 'finished', rating: 8 }]);
});

step('a rating given before the game became the game of the month is already there', async () => {
  await signIn('C');
  await save(G2, { id: randomUUID(), status_after: 'finished', ended_precision: null, rating: 8, visibility: 'public' });
  await signIn('D');
  await save(G2, { id: randomUUID(), status_after: 'finished', ended_precision: null, rating: 3, visibility: 'private' });
  assert.equal(await progress('C', G2), null);
  await asRoot();
  await db.query('UPDATE club_cycles SET game_id = $1 WHERE id = $2', [G2, w.CYCLE]);
  assert.deepEqual(await progress('C', G2), { status: 'not_started', rating: 8 });
  assert.equal(await progress('D', G2), null, 'a private registro stays private');
});

step('the feed joins a day of registros without review, before the limit, and leaves reviews alone', async () => {
  await signIn('D');
  for (let index = 0; index < 20; index += 1) {
    await inspect(() => db.query('INSERT INTO games(id, title) VALUES ($1, $2)', [w.id(500 + index), `Lote ${index}`]));
    await resetLimits();
    await save(w.id(500 + index), { id: randomUUID(), status_after: 'finished', ended_precision: null, visibility: 'public' });
  }
  await save(G1, { id: randomUUID(), status_after: 'finished', ended_precision: null, review: 'Com resenha.', visibility: 'public' });
  await save(G2, { id: randomUUID(), status_after: 'finished', ended_precision: null, visibility: 'private' });
  await setStatus(G3, 'finished');
  await signIn('B');
  await save(G1, { id: randomUUID(), status_after: 'abandoned', ended_precision: null, visibility: 'public' });
  await signIn('C');
  for (const author of ['B', 'D'] as const) await call('follow_user($1)', [w.U[author]]);
  const { activity } = await call<{ activity: Array<{ kind: string; user: { id: string }; game: { id: string }; log: { review: string | null }; group?: { count: number; items: Array<{ game: { id: string }; log: object }> } }> }>('explore_friends()');
  assert.deepEqual(activity.map((item) => [item.kind, item.user.id, item.log.review, item.group?.count ?? null]).sort(), [
    ['log', w.U.B, null, null],
    ['log', w.U.D, 'Com resenha.', null],
    ['log', w.U.D, null, 20],
  ].sort());
  const group = activity.find((item) => item.group)!.group!;
  assert.equal(new Set(group.items.map((item) => item.game.id)).size, 20);
});

step('a review is news when it is written, however old its registro is', async () => {
  const review = (name: string) => `${name}: uma resenha pública com tamanho suficiente para a tela inicial.`;
  await signIn('B');
  const id = randomUUID();
  await start(G1, id);
  await age('B');
  await signIn('D');
  await save(G2, { id: randomUUID(), status_after: 'finished', ended_precision: null, review: review('Antes'), visibility: 'public' });
  await inspect(async () => {
    await db.query("SELECT set_config('clube.registro', 'restore', true)");
    await db.query("UPDATE game_logs SET feed_at = feed_at - interval '1 hour' WHERE user_id = $1", [w.U.D]);
    await db.query("SELECT set_config('clube.registro', '', true)");
  });
  await signIn('B');
  await save(G1, { id, status_after: 'finished', ended_precision: null, review: review('Depois'), visibility: 'public' });
  const { reviews } = await call<{ reviews: Array<{ user: { id: string } }> }>('explore_home()');
  assert.deepEqual(reviews.map((item) => item.user.id).filter((author) => author === w.U.B || author === w.U.D), [w.U.B, w.U.D]);
});

step('the migration gives each status a private, undated registro and changes nothing else', async () => {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U.C]);
  await db.query('DELETE FROM club_cycles WHERE id = $1', [w.OLD_CYCLE]);
  const people = { finished: 'C', playing: 'D', want: 'B' } as const;
  for (const [value, key] of Object.entries(people))
    await db.query("INSERT INTO game_statuses(user_id, game_id, status, created_at, updated_at) VALUES ($1, $2, $3, '2026-09-01', '2026-09-02')", [w.U[key], G1, value]);
  await db.query("INSERT INTO game_progress(user_id, game_id, status, rating, rating_details) VALUES ($1, $2, 'finished', 8.7, '{\"fun\": 9.5, \"story\": null}')", [w.U.C, G1]);
  const before = async (game: string, at: string, result: string | null, rating: number | null, review: string | null = null) =>
    db.query(`INSERT INTO game_logs(user_id, game_id, played_on, status_after, rating, liked, review, visibility, created_at, updated_at)
      VALUES ($1, $2, $3::date, $4, $5, true, $6, 'public', $3::date, $3::date)`, [w.U.C, game, at, result, rating, review]);
  await before(G2, '2026-10-01', 'playing', 6);
  await before(G2, '2026-10-20', 'finished', 8, 'Boa.');
  await before(G3, '2026-10-05', 'playing', null);
  await before(G0, '2026-10-07', null, 7);
  await db.query("INSERT INTO game_statuses(user_id, game_id, status, updated_at) VALUES ($1, $2, 'completed', '2026-10-21'), ($1, $3, 'playing', '2026-10-05'), ($1, $4, 'abandoned', '2026-10-08')", [w.U.C, G2, G3, G0]);
  const old = 'SELECT id, user_id, game_id, played_on, rating, rating_details, liked, review, spoiler, platform, replay, visibility, created_at, updated_at FROM game_logs';
  const logsBefore = await rows(`${old} WHERE user_id = ANY ($1) ORDER BY id`, [Object.values(w.U)]);
  const rest = async () => [
    await rows('SELECT * FROM game_statuses ORDER BY user_id, game_id'), await rows('SELECT * FROM game_progress ORDER BY id'),
    await rows('SELECT * FROM favorite_games'), await rows('SELECT * FROM backlogs'), await rows('SELECT * FROM user_notifications'), await rows('SELECT * FROM notification_outbox'),
  ];
  const restBefore = await rest();
  await db.query('SET LOCAL session_replication_role = origin');
  const sql = readFileSync(new URL('../../supabase/migrations/20261205010000_registros.sql', import.meta.url), 'utf8');
  await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  assert.deepEqual(await rest(), restBefore);
  assert.deepEqual(await rows(`${old} WHERE id = ANY ($1) ORDER BY id`, [logsBefore.map((row) => row.id)]), logsBefore);
  assert.equal(await orphans(), 0);
  assert.deepEqual(await shape('C', G1), [['finished', null, null, 9]]);
  assert.deepEqual(await shape('D', G1), [['playing', null, null, null]]);
  assert.deepEqual(await shape('B', G1), []);
  assert.deepEqual(await shape('C', G2), [['completed', null, '2026-10-20/day', 8], [null, null, '2026-10-01/day', 6]]);
  assert.deepEqual(await shape('C', G3), [['playing', '2026-10-05/day', null, null]]);
  assert.deepEqual(await shape('C', G0), [['abandoned', null, null, null], [null, null, '2026-10-07/day', 7]]);
  const created = await rows('SELECT DISTINCT visibility, feed_at, implied FROM game_logs WHERE user_id = ANY ($1) AND NOT id = ANY ($2)', [Object.values(w.U), logsBefore.map((row) => row.id)]);
  assert.deepEqual(created, [{ visibility: 'private', feed_at: null, implied: true }]);
  for (const reader of ['H', 'A', null] as const) {
    await as(reader);
    assert.equal((await rows('SELECT 1 FROM game_logs WHERE user_id = $1 AND game_id = $2', [w.U.C, G1])).length, 0, reader ?? 'signed out');
  }
});

step('the rating scale is a personal preference, stars unless changed', async () => {
  await as('C');
  assert.deepEqual(await rows('SELECT rating_scale FROM account_preferences WHERE user_id = auth.uid()'), [{ rating_scale: 5 }]);
  await db.query('UPDATE account_preferences SET rating_scale = 10 WHERE user_id = auth.uid()');
  assert.equal((await attempt('UPDATE account_preferences SET rating_scale = 100 WHERE user_id = auth.uid()')).error?.constraint, 'account_preferences_rating_scale_check');
});

test('no registro test leaves the shared settings on', async () => {
  assert.equal((await db.query("SELECT current_setting('clube.registro', true) AS mode")).rows[0].mode || '', '');
});
