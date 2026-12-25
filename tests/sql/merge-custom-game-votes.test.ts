import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world('c4e2');
const db = connect();
const { as, asRoot, asService, attempt, call, failure, resetLimits, rows, step } = helpers(db, w);
const [G0, OFFICIAL, OTHER] = w.GAMES;
const MONTH = '2026-12';
const NEXT_MONTH = '2027-01';
const CLOSED_MONTH = '2026-11';

type Choice = 'would_play' | 'neutral' | 'would_not_play';
type Tally = { club_id: string; vote_month: string; game_id: string; would_play: number; neutral: number; would_not_play: number; added_at: Date | null };
type Merge = { moved: Record<string, number>; deduplicated: number; remaining: number; already_merged?: boolean };
type Outcome = { privacy: string; my_choice: Choice | null; counts: Record<Choice, number> | null; leader_id: string | null };

before(() => setup(db, w));
after(() => teardown(db));

async function createCustom(title = 'Jogo da casa') {
  await as('C');
  await resetLimits();
  return (await call<{ id: string }>('to_jsonb(create_custom_game($1, $2))', [w.CLUB, title])).id;
}

async function vote(key: UserKey, game: string, choice: Choice | null, club = w.CLUB) {
  await as(key);
  await resetLimits();
  return call<Outcome>('cast_vote($1, $2, $3, $4)', [club, MONTH, game, choice]);
}

async function storedVote(key: UserKey, game: string, month: string, choice: Choice, daysAgo = 0, club = w.CLUB) {
  await asRoot();
  await db.query('ALTER TABLE votes DISABLE TRIGGER USER');
  await db.query('ALTER TABLE votes ENABLE TRIGGER tally_vote');
  await db.query(`INSERT INTO votes(club_id, user_id, game_id, vote_month, choice, created_at)
    VALUES ($1, $2, $3, $4, $5, now() - make_interval(days => $6))`, [club, w.U[key], game, month, choice, daysAgo]);
  await db.query('ALTER TABLE votes ENABLE TRIGGER USER');
}

async function merge(custom: string) {
  await asService();
  const result = await call<Merge>('merge_custom_game($1, $2)', [custom, OFFICIAL]);
  await asRoot();
  return result;
}

const COUNTED = 'would_play + neutral + would_not_play > 0';
async function tallies() {
  await asRoot();
  return rows<Tally>(`SELECT club_id, vote_month, game_id, would_play, neutral, would_not_play, added_at
    FROM private.club_vote_tallies WHERE ${COUNTED} ORDER BY club_id, vote_month, game_id`);
}

async function tallyOf(game: string, month = MONTH, club = w.CLUB) {
  const found = (await tallies()).find(t => t.game_id === game && t.vote_month === month && t.club_id === club);
  return found && [found.would_play, found.neutral, found.would_not_play];
}

async function assertTalliesMatchVotes() {
  const stored = await tallies();
  assert.deepEqual(stored, await rows<Tally>(`SELECT club_id, vote_month, game_id,
      count(*) FILTER (WHERE choice = 'would_play')::int AS would_play,
      count(*) FILTER (WHERE choice = 'neutral')::int AS neutral,
      count(*) FILTER (WHERE choice = 'would_not_play')::int AS would_not_play,
      min(created_at) AS added_at
    FROM votes WHERE choice IN ('would_play', 'neutral', 'would_not_play')
    GROUP BY club_id, vote_month, game_id ORDER BY club_id, vote_month, game_id`));
}

async function freeze(game: string, position: number) {
  await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, vote_count, would_play_count,
      voter_ids, would_play_user_ids, playtime_points, rating_multiplier, total_points)
    VALUES ($1, '2026-10', $2, $3, $4, 1, 1, $5, $5, 1, 1, 2)`, [w.CLUB, CLOSED_MONTH, game, position, [w.U.C]]);
}

step('both games have votes in the same club and month: the counts are added up', async () => {
  const custom = await createCustom();
  await vote('A', custom, 'would_play');
  await vote('B', custom, 'neutral');
  await vote('C', OFFICIAL, 'would_play');
  await vote('D', OFFICIAL, 'would_not_play');

  const result = await merge(custom);

  assert.equal(result.remaining, 0);
  assert.equal(result.deduplicated, 0, 'no vote was dropped');
  assert.deepEqual(await tallyOf(OFFICIAL), [2, 1, 1]);
  assert.equal(await tallyOf(custom), undefined);
  await assertTalliesMatchVotes();
});

step('one person who voted for both games counts once, with the vote given to the official game', async () => {
  const custom = await createCustom();
  await vote('A', custom, 'would_play');
  await vote('A', OFFICIAL, 'would_not_play');
  await vote('B', custom, 'would_play');

  assert.equal((await merge(custom)).deduplicated, 1);

  assert.deepEqual(await rows('SELECT user_id, choice FROM votes WHERE game_id = $1 ORDER BY user_id', [OFFICIAL]),
    [{ user_id: w.U.A, choice: 'would_not_play' }, { user_id: w.U.B, choice: 'would_play' }]);
  assert.deepEqual(await tallyOf(OFFICIAL), [1, 0, 1]);
  await assertTalliesMatchVotes();
});

step('the ballot date is the earliest vote that remains', async () => {
  const custom = await createCustom();
  await storedVote('A', custom, MONTH, 'would_play', 5);
  await storedVote('A', OFFICIAL, MONTH, 'would_play', 1);
  await storedVote('B', custom, MONTH, 'would_play', 3);

  await merge(custom);

  await assertTalliesMatchVotes();
  assert.deepEqual(await tallyOf(OFFICIAL), [2, 0, 0]);
});

step('only one of the games has votes', async () => {
  const onlyCustom = await createCustom();
  await vote('A', onlyCustom, 'would_play');
  await merge(onlyCustom);
  assert.deepEqual(await tallyOf(OFFICIAL), [1, 0, 0]);
  await assertTalliesMatchVotes();

  const noVotes = await createCustom('Sem votos');
  await merge(noVotes);
  assert.deepEqual(await tallyOf(OFFICIAL), [1, 0, 0]);
  await assertTalliesMatchVotes();
});

step('a vote withdrawn from the official game does not block the merge', async () => {
  const custom = await createCustom();
  await vote('B', OFFICIAL, 'would_play');
  await vote('B', OFFICIAL, null);
  await vote('A', custom, 'would_play');

  await merge(custom);

  assert.deepEqual(await tallyOf(OFFICIAL), [1, 0, 0]);
  await assertTalliesMatchVotes();
});

step('other months, other clubs and other games keep their own counts', async () => {
  const custom = await createCustom();
  await vote('A', custom, 'would_play');
  await vote('B', OFFICIAL, 'would_play');
  await vote('B', OTHER, 'neutral');
  await vote('H', OFFICIAL, 'would_not_play', w.OTHER_CLUB);
  await storedVote('B', custom, NEXT_MONTH, 'neutral');
  await storedVote('D', OFFICIAL, CLOSED_MONTH, 'would_play');

  await merge(custom);

  assert.deepEqual(await tallyOf(OFFICIAL), [2, 0, 0]);
  assert.deepEqual(await tallyOf(OTHER), [0, 1, 0]);
  assert.deepEqual(await tallyOf(OFFICIAL, MONTH, w.OTHER_CLUB), [0, 0, 1]);
  assert.deepEqual(await tallyOf(OFFICIAL, NEXT_MONTH), [0, 1, 0]);
  assert.deepEqual(await tallyOf(OFFICIAL, CLOSED_MONTH), [1, 0, 0]);
  await assertTalliesMatchVotes();
});

step('voting goes on after the merge, and a second merge changes nothing', async () => {
  const custom = await createCustom();
  await vote('A', custom, 'would_play');
  await vote('B', OFFICIAL, 'would_play');
  await merge(custom);

  const afterMerge = await tallies();
  assert.equal((await merge(custom)).already_merged, true);
  assert.deepEqual(await tallies(), afterMerge);

  const outcome = await vote('A', OFFICIAL, 'would_not_play');
  assert.deepEqual(outcome.counts, { would_play: 1, neutral: 0, would_not_play: 1 });
  await vote('B', OFFICIAL, null);
  assert.deepEqual(await tallyOf(OFFICIAL), [0, 0, 1]);
  await assertTalliesMatchVotes();
});

step('a closed month keeps its frozen result when only the custom game is in it', async () => {
  const custom = await createCustom();
  await storedVote('C', custom, CLOSED_MONTH, 'would_play');
  await freeze(custom, 1);
  await freeze(OTHER, 2);
  await db.query('UPDATE club_cycles SET game_id = $1 WHERE id = $2', [custom, w.OLD_CYCLE]);
  await vote('A', custom, 'would_play');
  await vote('B', OFFICIAL, 'would_play');
  const frozen = 'SELECT to_jsonb(s) - $1::text AS row FROM ranking_snapshots s WHERE club_id = $2 ORDER BY position';
  await asRoot();
  const beforeMerge = await rows(frozen, ['game_id', w.CLUB]);

  await merge(custom);

  assert.deepEqual(await rows(frozen, ['game_id', w.CLUB]), beforeMerge);
  assert.deepEqual(await rows('SELECT game_id FROM ranking_snapshots WHERE club_id = $1 ORDER BY position', [w.CLUB]),
    [{ game_id: OFFICIAL }, { game_id: OTHER }]);
  assert.deepEqual(await rows('SELECT game_id, status FROM club_cycles WHERE id = $1', [w.OLD_CYCLE]), [{ game_id: OFFICIAL, status: 'closed' }]);
  await assertTalliesMatchVotes();
});

step('a closed month with both games refuses the merge and leaves votes and counts alone', async () => {
  const custom = await createCustom();
  await storedVote('C', custom, CLOSED_MONTH, 'would_play');
  await storedVote('D', OFFICIAL, CLOSED_MONTH, 'would_play');
  await freeze(custom, 1);
  await freeze(OFFICIAL, 2);
  const state = async () => [await tallies(), await rows('SELECT id, game_id, choice FROM votes ORDER BY id'),
    await rows('SELECT game_id, position FROM ranking_snapshots WHERE club_id = $1 ORDER BY position', [w.CLUB])];
  const beforeMerge = await state();

  await asService();
  assert.equal(await failure('merge_custom_game($1, $2)', [custom, OFFICIAL]), 'custom_game_merge_conflict');

  assert.deepEqual(await state(), beforeMerge);
});

step('a secret ballot stays secret after the merge', async () => {
  const custom = await createCustom();
  await vote('A', custom, 'would_play');
  await vote('B', OFFICIAL, 'would_not_play');
  await asRoot();
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.CLUB]);

  await merge(custom);

  await as('A');
  assert.deepEqual(await rows('SELECT user_id FROM votes WHERE game_id = $1 AND club_id = $2', [OFFICIAL, w.CLUB]), [{ user_id: w.U.A }]);
  assert.equal((await attempt('SELECT * FROM private.club_vote_tallies')).error?.code, '42501');
  const outcome = await vote('C', G0, 'neutral');
  assert.deepEqual([outcome.privacy, outcome.counts, outcome.leader_id], ['hidden', null, null]);
  await assertTalliesMatchVotes();
});

step('only the service may merge, through a definer function with a fixed search_path', async () => {
  await asRoot();
  assert.deepEqual(await rows(`SELECT p.prosecdef, p.proconfig, p.proowner = c.relowner AS owns_votes,
      (SELECT array_agg(a.grantee::regrole::text ORDER BY 1) FROM aclexplode(p.proacl) a WHERE a.grantee <> p.proowner) AS grantees
    FROM pg_proc p, pg_class c WHERE p.oid = 'public.merge_custom_game(uuid,uuid)'::regprocedure AND c.oid = 'public.votes'::regclass`),
  [{ prosecdef: true, proconfig: ['search_path=public'], owns_votes: true, grantees: ['service_role'] }]);
  for (const key of ['A', null] as const) {
    await as(key);
    assert.equal((await attempt('SELECT merge_custom_game($1, $2)', [G0, OFFICIAL])).error?.code, '42501');
  }
});
