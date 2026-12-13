import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world('b4d1');
const db = connect();
const { as, asRoot, attempt, call, rows, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const MONTH = '2026-12';

before(() => setup(db, w));
after(() => teardown(db));

type Tally = { game_id: string; would_play: number; neutral: number; would_not_play: number; added_at: Date | null };
type Outcome = { game_id: string; privacy: string; my_choice: string | null; counts: Record<string, number> | null; leader_id: string | null };
type Ranking = { mode: string; privacy: string; items: Array<{ game: { id: string }; would_play_count: number; neutral_count: number; would_not_play_count: number; points: number; my_choice: string | null; would_play: Array<{ id: string; name: string }>; added_at: string }> };

async function tallies() {
  await asRoot();
  return rows<Tally>(`SELECT game_id, would_play, neutral, would_not_play, added_at FROM private.club_vote_tallies
    WHERE club_id = $1 AND vote_month = $2 AND would_play + neutral + would_not_play > 0 ORDER BY game_id`, [w.CLUB, MONTH]);
}

async function recomputed() {
  await asRoot();
  return rows<Tally>(`SELECT game_id,
      count(*) FILTER (WHERE choice = 'would_play')::int AS would_play,
      count(*) FILTER (WHERE choice = 'neutral')::int AS neutral,
      count(*) FILTER (WHERE choice = 'would_not_play')::int AS would_not_play,
      min(created_at) AS added_at
    FROM votes WHERE club_id = $1 AND vote_month = $2 AND choice IN ('would_play', 'neutral', 'would_not_play')
    GROUP BY game_id ORDER BY game_id`, [w.CLUB, MONTH]);
}

async function vote(key: 'A' | 'B' | 'C' | 'D', game: string, choice: string | null) {
  await as(key);
  return call<Outcome>('cast_vote($1, $2, $3, $4)', [w.CLUB, MONTH, game, choice]);
}

step('tallies follow inserts, choice changes, deletes and direct table writes from old clients', async () => {
  await vote('A', G0, 'would_play');
  await vote('B', G0, 'would_not_play');
  await vote('C', G1, 'neutral');
  assert.deepEqual(await tallies(), await recomputed());

  await vote('B', G0, 'would_play');
  await vote('C', G1, null);
  assert.deepEqual(await tallies(), await recomputed());

  await as('D');
  await db.query(`INSERT INTO votes (club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, $4, 'would_play')
    ON CONFLICT (club_id, user_id, game_id, vote_month) DO UPDATE SET choice = excluded.choice`, [w.CLUB, w.U.D, G2, MONTH]);
  await db.query(`UPDATE votes SET choice = 'would_not_play', reason = NULL WHERE club_id = $1 AND user_id = $2 AND game_id = $3`, [w.CLUB, w.U.D, G2]);
  await db.query('DELETE FROM votes WHERE club_id = $1 AND user_id = $2 AND game_id = $3', [w.CLUB, w.U.D, G2]);
  const now = await tallies();
  assert.deepEqual(now, await recomputed());
  assert.deepEqual(now.map(t => t.game_id), [G0], 'a game whose last vote is removed leaves the ballot');
});

step('removing the earliest vote moves the ballot entry date to the next vote', async () => {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(`INSERT INTO votes (club_id, user_id, game_id, vote_month, choice, created_at, cycle_id) VALUES
    ($1, $2, $4, $5, 'would_play', now() - interval '2 days', $6), ($1, $3, $4, $5, 'neutral', now() - interval '1 day', $6)`,
  [w.CLUB, w.U.A, w.U.B, G3, MONTH, w.CYCLE]);
  await db.query(`INSERT INTO private.club_vote_tallies (club_id, vote_month, game_id, would_play, neutral, added_at)
    VALUES ($1, $2, $3, 1, 1, now() - interval '2 days')`, [w.CLUB, MONTH, G3]);
  await db.query('SET LOCAL session_replication_role = origin');
  const before = (await tallies()).find(t => t.game_id === G3)!;
  await vote('A', G3, null);
  const later = (await tallies()).find(t => t.game_id === G3)!;
  assert.ok(later.added_at! > before.added_at!);
  assert.deepEqual(await tallies(), await recomputed());
});

step('cast_vote returns the game counts and the leader, and the rules of the votes table still apply', async () => {
  await vote('A', G1, 'would_play');
  await vote('B', G1, 'would_play');
  const outcome = await vote('C', G0, 'would_not_play');
  assert.equal(outcome.privacy, 'open');
  assert.equal(outcome.my_choice, 'would_not_play');
  assert.deepEqual(outcome.counts, { would_play: 0, neutral: 0, would_not_play: 1 });
  assert.equal(outcome.leader_id, G1);

  await as('C');
  const reason = await call<Outcome>("cast_vote($1, $2, $3, 'would_play', 'not_interested', '  texto  ')", [w.CLUB, MONTH, G1]);
  assert.equal(reason.counts!.would_play, 3);
  const [row] = await rows<{ reason: string | null; reason_text: string | null }>('SELECT reason, reason_text FROM votes WHERE user_id = $1 AND game_id = $2', [w.U.C, G1]);
  assert.deepEqual(row, { reason: null, reason_text: null }, 'reasons are kept only for "não jogaria"');

  await as('H');
  const outsider = await attempt('SELECT cast_vote($1, $2, $3, $4)', [w.CLUB, MONTH, G0, 'would_play']);
  assert.equal(outsider.error?.code, '42501');
  await as('A');
  const closed = await attempt('SELECT cast_vote($1, $2, $3, $4)', [w.CLUB, '2026-11', G0, 'would_play']);
  assert.match(closed.error?.message ?? '', /cycle_closed/);
});

step('a hidden ballot returns only my own choice', async () => {
  await vote('A', G1, 'would_play');
  await asRoot();
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.CLUB]);
  const outcome = await vote('B', G1, 'neutral');
  assert.deepEqual({ ...outcome, game_id: undefined }, { game_id: undefined, vote_month: MONTH, privacy: 'hidden', my_choice: 'neutral', counts: null, leader_id: null });
});

step('club_ranking reads the tallies: counts, order, my choice and voter cards match the votes', async () => {
  await vote('A', G0, 'would_play');
  await vote('B', G0, 'would_play');
  await vote('C', G0, 'would_not_play');
  await vote('A', G1, 'neutral');
  await vote('B', G2, 'would_not_play');
  await as('A');
  const ranking = await call<Ranking>('club_ranking($1, $2)', [w.CLUB, MONTH]);
  assert.equal(ranking.mode, 'live');
  assert.deepEqual(ranking.items.map(i => [i.game.id, i.would_play_count, i.neutral_count, i.would_not_play_count, i.points, i.my_choice]), [
    [G0, 2, 0, 1, 1, 'would_play'],
    [G1, 0, 1, 0, 0, 'neutral'],
    [G2, 0, 0, 1, -1, null],
  ]);
  assert.deepEqual(ranking.items[0].would_play.map(p => p.name).sort(), ['Pessoa A', 'Pessoa B'], 'voters share one transaction time, so only membership is checked');

  await as('H');
  assert.deepEqual(await call('club_ranking($1, $2)', [w.CLUB, MONTH]), { mode: 'snapshot', privacy: 'open', items: [] }, 'a non-member sees nothing');

  await asRoot();
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.CLUB]);
  await as('B');
  const hidden = await call<Ranking>('club_ranking($1, $2)', [w.CLUB, MONTH]);
  assert.equal(hidden.privacy, 'hidden');
  assert.deepEqual(hidden.items.map(i => [i.game.id, i.would_play_count + i.neutral_count + i.would_not_play_count, i.my_choice]).sort(), [
    [G0, 1, 'would_play'], [G1, 0, null], [G2, 1, 'would_not_play'],
  ].sort(), 'a hidden ballot lists every game but counts only my vote');
});

step('club_ranking lists completions only from libraries the viewer may read', async () => {
  await vote('A', G0, 'would_play');
  await asRoot();
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U.B]);
  await db.query("UPDATE account_preferences SET library_visibility = 'private' WHERE user_id = $1", [w.U.C]);
  await db.query("INSERT INTO game_progress (user_id, game_id, status) VALUES ($1, $3, 'finished'), ($2, $3, 'finished')", [w.U.B, w.U.C, G0]);
  await as('A');
  const ranking = await call<Ranking & { items: Array<{ completed_by: Array<{ id: string }>; completed_count: number }> }>('club_ranking($1, $2)', [w.CLUB, MONTH]);
  const item = ranking.items.find(i => i.game.id === G0)!;
  assert.deepEqual(item.completed_by.map(p => p.id), [w.U.B], 'a private library stays out of the ranking');
  assert.equal(item.completed_count, 1);
  await as('C');
  const own = await call<Ranking & { items: Array<{ completed_by: Array<{ id: string }> }> }>('club_ranking($1, $2)', [w.CLUB, MONTH]);
  assert.ok(own.items.find(i => i.game.id === G0)!.completed_by.some(p => p.id === w.U.C), 'my own completion always counts');
});
