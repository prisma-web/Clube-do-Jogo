import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { buildRetrospectiveYear } from '../../packages/domain/src/retrospective';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9651);
const db = connect();
const { as, call, failure, rows, step } = helpers(db, w);
const YEAR = 2025;
const PEOPLE = 24;

type Input = Parameters<typeof buildRetrospectiveYear>[0];
type Tallies = Pick<Input, 'votes' | 'comments' | 'reactions'> & { chosen: Input['rankingSnapshots']; runners_up: Input['rankingSnapshots']; vote_totals: NonNullable<Input['voteTotals']> };

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(`CREATE TEMP TABLE crowd ON COMMIT DROP AS SELECT n, md5('year' || n)::uuid AS id FROM generate_series(1, ${PEOPLE}) n`);
  await db.query('GRANT SELECT ON crowd TO authenticated');
  await db.query("INSERT INTO auth.users(id, email, aud, role) SELECT id, n || '@year.test', 'authenticated', 'authenticated' FROM crowd");
  await db.query('INSERT INTO auth.sessions(id, user_id) SELECT id, id FROM crowd');
  await db.query("INSERT INTO profiles(id, name) SELECT id, 'Pessoa ' || n FROM crowd");
  await db.query(`INSERT INTO club_memberships(club_id, user_id, status) SELECT c.id, a.id, CASE WHEN a.n % 8 = 0 THEN 'banned' WHEN a.n % 9 = 0 THEN 'left' ELSE 'active' END
    FROM crowd a, (VALUES (0, $1::uuid), (1, $2::uuid)) c(n, id) WHERE a.n % 3 <> c.n`, [w.CLUB, w.OTHER_CLUB]);
  await db.query("INSERT INTO user_blocks(user_id, blocked_user_id) SELECT a.id, b.id FROM crowd a, crowd b WHERE a.n <> b.n AND abs(hashtext(a.n || 'block' || b.n)) % 100 < 10");
  await db.query("INSERT INTO games(id, title) SELECT md5('year game' || n)::uuid, 'Jogo do ano ' || n FROM generate_series(1, 12) n");
  await db.query(`CREATE TEMP TABLE played ON COMMIT DROP AS SELECT c.id AS club, m, to_char(make_date(y, m, 1), 'YYYY-MM') AS month, md5('year game' || (1 + (m * 5) % 12))::uuid AS game
    FROM (VALUES ($1::uuid), ($2::uuid)) c(id), (VALUES (${YEAR - 1}), (${YEAR})) y(y), generate_series(1, 12) m WHERE m <> 4`, [w.CLUB, w.OTHER_CLUB]);
  await db.query("INSERT INTO club_cycles(id, club_id, month, game_id, status, started_at, ends_at) SELECT gen_random_uuid(), club, month, game, 'closed', now(), now() FROM played");
  await db.query("UPDATE club_cycles SET status = CASE WHEN month = $2 THEN 'active' ELSE 'closed' END WHERE club_id = $1", [w.OTHER_CLUB, `${YEAR}-11`]);
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [w.OTHER_CLUB]);
  await db.query(`INSERT INTO votes(user_id, game_id, vote_month, choice, club_id) SELECT a.id, md5('year game' || g)::uuid, p.month, (ARRAY['would_play', 'neutral', 'would_not_play'])[1 + abs(hashtext(a.n || ':' || g || p.month)) % 3], p.club
    FROM played p, crowd a, generate_series(1, 12) g WHERE abs(hashtext(g || '/' || a.n || p.month || p.club)) % 100 < 50`);
  await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, vote_count, voter_ids, playtime_points, rating_multiplier, total_points, would_play_count, neutral_count, would_not_play_count, would_play_user_ids, neutral_user_ids, would_not_play_user_ids)
    SELECT club_id, vote_month, vote_month, game_id, row_number() OVER (PARTITION BY club_id, vote_month ORDER BY count(*) FILTER (WHERE choice = 'would_play') DESC, game_id), count(*), array_agg(user_id), 1, 1, 0,
      count(*) FILTER (WHERE choice = 'would_play'), count(*) FILTER (WHERE choice = 'neutral'), count(*) FILTER (WHERE choice = 'would_not_play'),
      coalesce(array_agg(user_id) FILTER (WHERE choice = 'would_play'), '{}'), coalesce(array_agg(user_id) FILTER (WHERE choice = 'neutral'), '{}'), coalesce(array_agg(user_id) FILTER (WHERE choice = 'would_not_play'), '{}')
    FROM votes WHERE club_id IN ($1, $2) AND right(vote_month, 2) <> '07' GROUP BY club_id, vote_month, game_id`, [w.CLUB, w.OTHER_CLUB]);
  await db.query(`INSERT INTO club_comments(id, user_id, game_id, club_month, body, club_id) SELECT md5(p.club || p.month || a.n || ':' || k)::uuid, a.id, CASE WHEN k = 3 THEN md5('year game12')::uuid ELSE p.game END, p.month, 'Oi', p.club
    FROM played p, crowd a, generate_series(1, 3) k WHERE (a.n + p.m + k) % 4 < 2`);
  await db.query(`INSERT INTO comment_reactions(comment_id, user_id, game_id, club_month, emoji, club_id) SELECT m.id, a.id, m.game_id, m.club_month, (ARRAY['🎮', '🔥', '😂'])[1 + abs(hashtext(m.id::text || a.n)) % 3], m.club_id
    FROM club_comments m JOIN crowd a ON abs(hashtext(a.n || m.id::text)) % 100 < 12 WHERE m.club_id IN ($1, $2)`, [w.CLUB, w.OTHER_CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

async function yearFrom(club: string, viewer: string, source: 'rows' | 'tallies') {
  const read = <T>(columns: string, table: string, month: string) => rows<T & object>(`SELECT ${columns} FROM ${table} WHERE club_id = $1 AND ${month} BETWEEN '${YEAR}-01' AND '${YEAR}-12'`, [club]) as Promise<T[]>;
  const base = {
    year: YEAR, viewerUserId: viewer, availableYears: [YEAR], progressSnapshots: [], liveProgress: [], cycleEvents: [], rewards: [], favorites: [], gotyCategories: [], gotyPicks: [], noteSnapshots: [], notes: [], rewardGrants: [],
    cycles: await read<Input['cycles'][number]>('month, game_id, status, NULL AS started_at, NULL AS closed_at', 'club_cycles', 'month'),
    games: await rows('SELECT id, title FROM games') as unknown as Input['games'],
    profiles: await rows('SELECT id, name FROM profiles WHERE id IN (SELECT id FROM crowd) ORDER BY id') as unknown as Input['profiles'],
  };
  if (source === 'rows') {
    return buildRetrospectiveYear({
      ...base,
      rankingSnapshots: await read('*', 'ranking_snapshots', 'target_month'),
      votes: await read('*', 'votes', 'vote_month'),
      comments: await read('*', 'club_comments', 'club_month'),
      reactions: await read('*', 'comment_reactions', 'club_month'),
    });
  }
  const { chosen, runners_up, vote_totals, ...counted } = await call<Tallies>('club_year_tallies($1, $2)', [club, YEAR]);
  return buildRetrospectiveYear({ ...base, ...counted, rankingSnapshots: [...chosen, ...runners_up], voteTotals: vote_totals });
}

step('every reader gets the same retrospective from the counts as from the rows the policies let them read', async () => {
  const seen = { votes: 0, comments: 0, reactions: 0, outside: 0, secret: 0, commenters: new Set<number>() };
  for (const { id } of await rows<{ id: string }>('SELECT id FROM crowd ORDER BY n')) {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: 'authenticated', session_id: id, aal: 'aal1' })]);
    await db.query('SET LOCAL ROLE authenticated');
    for (const club of [w.CLUB, w.OTHER_CLUB]) {
      const expected = await yearFrom(club, id, 'rows');
      assert.deepEqual(await yearFrom(club, id, 'tallies'), expected, `${id} in ${club}`);
      if (!expected.totalVotes) seen.outside += 1;
      if (club === w.OTHER_CLUB && expected.totalVotes) {
        const december = await rows<{ others: number }>(`SELECT count(*) FILTER (WHERE user_id <> $2)::int AS others FROM votes WHERE club_id = $1 AND vote_month = '${YEAR}-12'`, [club, id]);
        assert.equal(december[0].others, 0);
        seen.secret += 1;
      }
      seen.votes += expected.totalVotes;
      seen.comments += expected.totalComments;
      seen.reactions += expected.totalReactions;
      seen.commenters.add(expected.totalComments);
    }
  }
  assert.ok(seen.votes > 10_000 && seen.comments > 2_000 && seen.reactions > 2_000, JSON.stringify(seen));
  assert.ok(seen.secret > 5, 'some readers cannot see the votes of an open secret ballot');
  assert.ok(seen.outside > 10, 'some readers are outside the club and get nothing');
  assert.ok(seen.commenters.size > 5, 'blocks change how many comments each reader counts');
});

step('a signed-out visitor cannot call it', async () => {
  await as(null);
  assert.match((await failure('club_year_tallies($1, $2)', [w.CLUB, YEAR])) ?? '', /permission denied/);
});
