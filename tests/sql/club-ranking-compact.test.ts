import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import type { RankingItem } from '@clube-do-jogo/domain';
import { createDataClient } from '@clube-do-jogo/data';
import type { DataSupabaseClient } from '../../packages/data/src/supabase';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world('b4d2');
const db = connect();
const { as, asRoot, attempt, call, step } = helpers(db, w);
const MEMBERS = ['A', 'B', 'C', 'D'] as const;
const OPEN = '2026-11';
const CLOSED = '2026-10';

type Compact = { mode: string; privacy: string; me: number | null; people: Array<{ id: string; name: string }>; items: Array<Record<string, unknown>> };

before(async () => {
  await setup(db, w);
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = ANY($1)", [[w.U.A, w.U.C, w.U.E]]);
  await db.query(`UPDATE profiles SET avatar_url = 'https://x/a.webp', avatar_crop = '{"x":10,"y":20,"zoom":1.5}' WHERE id = $1`, [w.U.A]);
  const cast: Array<[UserKey, number, string, string | null, string | null]> = [
    ['A', 0, 'would_play', null, null], ['B', 0, 'would_play', null, null], ['C', 0, 'would_not_play', 'other', 'Não curto'], ['D', 0, 'neutral', null, null],
    ['B', 1, 'would_not_play', 'too_long', null], ['A', 1, 'would_play', null, null], ['E', 1, 'would_play', null, null],
    ['C', 2, 'neutral', null, null], ['F', 2, 'would_not_play', null, null], ['D', 3, 'would_play', null, null],
  ];
  for (const [n, [who, game, choice, reason, text]] of cast.entries())
    await db.query(`INSERT INTO votes(club_id, user_id, game_id, vote_month, choice, reason, reason_text, cycle_id, created_at)
      VALUES ($1, $2, $3, '2026-12', $4, $5, $6, $7, now() - make_interval(mins => $8))`, [w.CLUB, w.U[who], w.GAMES[game], choice, reason, text, w.CYCLE, n]);
  await db.query(`INSERT INTO private.club_vote_tallies(club_id, vote_month, game_id, would_play, neutral, would_not_play, added_at)
    SELECT club_id, vote_month, game_id, count(*) FILTER (WHERE choice = 'would_play'), count(*) FILTER (WHERE choice = 'neutral'),
      count(*) FILTER (WHERE choice = 'would_not_play'), min(created_at) FROM votes WHERE club_id = $1 GROUP BY 1, 2, 3`, [w.CLUB]);
  for (const [who, game] of [['A', 0], ['B', 0], ['C', 0], ['E', 1], ['D', 1]] as const)
    await db.query("INSERT INTO game_progress(user_id, game_id, status, finished_at) VALUES ($1, $2, 'finished', now())", [w.U[who], w.GAMES[game]]);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.B, w.GAMES[2]]);
  await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, would_play_user_ids, neutral_user_ids, would_not_play_user_ids,
      voter_ids, completed_user_ids, would_play_count, neutral_count, would_not_play_count, vote_count, completed_count, playtime_points, rating_multiplier, total_points, legacy_total_points)
    VALUES ($1, '2026-10', '2026-11', $2, 1, $4, $5, $6, $7, $8, 2, 1, 1, 4, 1, 3, 0.8, 9.6, NULL), ($1, '2026-10', '2026-11', $3, 2, '{}', '{}', '{}', $9, '{}', 0, 0, 0, 1, 0, 1, 0.5, 1, 2.5)`,
  [w.CLUB, w.GAMES[1], w.GAMES[0], [w.U.B, w.U.A], [w.U.H], [w.U.C], [w.U.C, w.U.H, w.U.A, w.U.B], [w.U.A], [w.U.D]]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const through = async (fn: 'club_ranking' | 'club_ranking_compact', userId: string, month: string) => {
  const supabase = {
    rpc: async (name: string, args: { target_club: string; vote_month: string }) => name === fn
      ? { data: JSON.parse(await call<string>(`${fn}($1, $2)::text`, [args.target_club, args.vote_month])), error: null }
      : { data: null, error: { code: 'PGRST202' } },
  } as unknown as DataSupabaseClient;
  return createDataClient({ supabase, clubId: w.CLUB }).readRanking({ userId, isDemo: false, month, historical: month === CLOSED });
};
const plain = (items: RankingItem[]) => JSON.parse(JSON.stringify(items, (key, value) => (key === 'reason' || key === 'reasonText') && value === null ? undefined : value));

async function secrecy(secret: boolean, revealed: boolean) {
  await asRoot();
  await db.query('UPDATE club_settings SET secret_voting = $2 WHERE club_id = $1', [w.CLUB, secret]);
  await db.query('UPDATE club_settings SET votes_revealed_cycle = $2 WHERE club_id = $1', [w.CLUB, revealed ? w.CYCLE : null]);
}

step('both formats read as the same ranking for every member, open, hidden, revealed and closed', async () => {
  const compact = new Map<string, RankingItem[]>();
  const scenes = [['open', false, false, OPEN], ['hidden', true, false, OPEN], ['revealed', true, true, OPEN], ['closed', false, false, CLOSED]] as const;
  for (const [scene, secret, revealed, month] of scenes) {
    await secrecy(secret, revealed);
    for (const member of MEMBERS) {
      await as(member);
      const items = await through('club_ranking_compact', w.U[member], month);
      assert.equal(items.length, scene === 'closed' ? 2 : 4, `${scene} ${member}`);
      compact.set(`${scene} ${member}`, items);
    }
  }
  for (const [scene, secret, revealed, month] of scenes) {
    await secrecy(secret, revealed);
    for (const member of MEMBERS) {
      await as(member);
      assert.deepEqual(plain(compact.get(`${scene} ${member}`)!), plain(await through('club_ranking', w.U[member], month)), `${scene} ${member}`);
    }
  }
});

step('a hidden ballot names nobody but the reader and carries no counts', async () => {
  await secrecy(true, false);
  for (const member of MEMBERS) {
    await as(member);
    const text = await call<string>('club_ranking_compact($1, $2)::text', [w.CLUB, '2026-12']);
    const result = JSON.parse(text) as Compact;
    assert.equal(result.privacy, 'hidden');
    assert.deepEqual(result.people.map(person => person.id), [w.U[member]]);
    for (const [key, id] of Object.entries(w.U)) if (key !== member) assert.equal(text.includes(id), false, `${member} sees ${key}`);
    assert.ok(result.items.every(item => item.counts === null));
  }
});

step('people outside the club and signed-out requests get nothing', async () => {
  for (const outsider of ['H', 'E', 'G'] as const) {
    await as(outsider);
    assert.deepEqual(await call('club_ranking_compact($1, $2)', [w.CLUB, '2026-12']), { mode: 'snapshot', privacy: 'open', me: null, people: [], items: [] });
  }
  await as(null);
  assert.equal((await attempt('SELECT club_ranking_compact($1, $2)', [w.CLUB, '2026-12'])).error?.code, '42501');
  await as('A');
  assert.equal((await attempt('SELECT club_ranking_compact($1, $2)', [w.CLUB, '2026-13'])).error?.code, '22023');
});
