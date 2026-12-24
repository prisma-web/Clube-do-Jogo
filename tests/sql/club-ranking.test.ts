import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { rankingVoters, type RankingItem } from '@clube-do-jogo/domain';
import { createDataClient } from '@clube-do-jogo/data';
import type { DataSupabaseClient } from '../../packages/data/src/supabase';
import { connect, helpers, setup, tallyVotesInReplicaMode, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9641);
const db = connect();
const { as, call, rows, step } = helpers(db, w);
const VIEWERS = Object.keys(w.U) as UserKey[];
const ACTIVE = '2026-11';
const MONTHS = ['2026-10', ACTIVE, '2026-05'];
const CARD_COLUMNS = ['id', 'igdb_id', 'title', 'duration_hours', 'average_rating', 'release_year', 'image_url', 'genres', 'platforms', 'platform_ids'] as const;

before(async () => {
  await setup(db, w);
  await tallyVotesInReplicaMode(db);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = ANY($1)", [[w.U.A, w.U.C, w.U.D, w.U.E]]);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.D, w.U.C]);
  await db.query(`UPDATE profiles SET avatar_url = 'https://x/a.webp', avatar_crop = '{"x":10,"y":20,"zoom":1.5}' WHERE id = $1`, [w.U.A]);
  await db.query("UPDATE games SET duration_hours = 12, average_rating = 83, release_year = 2001, genres = '{RPG}', platforms = '{PC}' WHERE id = $1", [w.GAMES[0]]);
  const cast: Array<[string, UserKey, number, string, string | null, string | null]> = [
    [w.CLUB, 'A', 0, 'would_play', null, null], [w.CLUB, 'B', 0, 'would_play', null, null], [w.CLUB, 'C', 0, 'would_not_play', 'other', 'Não curto'],
    [w.CLUB, 'D', 0, 'neutral', null, null], [w.CLUB, 'A', 1, 'would_play', null, null], [w.CLUB, 'B', 1, 'would_not_play', 'too_long', null],
    [w.CLUB, 'G', 1, 'would_play', null, null], [w.CLUB, 'C', 2, 'neutral', null, null], [w.CLUB, 'D', 3, 'would_play', null, null],
    [w.OTHER_CLUB, 'H', 2, 'would_play', null, null],
  ];
  for (const [n, [club, who, game, choice, reason, text]] of cast.entries())
    await db.query(`INSERT INTO votes(club_id, user_id, game_id, vote_month, choice, reason, reason_text, created_at)
      VALUES ($1, $2, $3, '2026-12', $4, $5, $6, now() - make_interval(mins => $7))`, [club, w.U[who], w.GAMES[game], choice, reason, text, n]);
  for (const [who, game] of [['A', 0], ['B', 0], ['C', 0], ['D', 1], ['E', 1]] as const)
    await db.query("INSERT INTO game_progress(user_id, game_id, status, finished_at) VALUES ($1, $2, 'finished', now())", [w.U[who], w.GAMES[game]]);
  for (const [who, game] of [['B', 2], ['A', 1]] as const)
    await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U[who], w.GAMES[game]]);
  await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, would_play_user_ids, neutral_user_ids, would_not_play_user_ids,
      voter_ids, completed_user_ids, would_play_count, neutral_count, would_not_play_count, vote_count, completed_count, playtime_points, rating_multiplier, total_points, legacy_total_points)
    VALUES ($1, '2026-10', '2026-11', $2, 1, $4, $5, $6, $7, $8, 2, 1, 1, 4, 1, 3, 0.8, 9.6, 7.2), ($1, '2026-10', '2026-11', $3, 2, $5, '{}', '{}', $5, '{}', 1, 0, 0, 1, 0, 1, 0.5, 1, NULL)`,
  [w.CLUB, w.GAMES[1], w.GAMES[0], [w.U.B, w.U.A], [w.U.G], [w.U.C], [w.U.C, w.U.G, w.U.A, w.U.B], [w.U.A]]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const ABSENT = { data: null, error: { code: 'PGRST202', message: 'Function not found' } };

function tableQuery(table: string) {
  const filters: string[] = [];
  const params: unknown[] = [];
  let value = 'to_jsonb(t)';
  let order = '';
  const query = {
    select(columns: string) {
      if (columns === '*, games (*)') value = "to_jsonb(t) || jsonb_build_object('games', (SELECT to_jsonb(g) FROM games g WHERE g.id = t.game_id))";
      else if (columns !== '*') value = `jsonb_build_object(${columns.split(',').map(column => `'${column.trim()}', t.${column.trim()}`).join(', ')})`;
      return query;
    },
    eq(column: string, wanted: unknown) { params.push(wanted); filters.push(`t.${column} = $${params.length}`); return query; },
    in(column: string, wanted: unknown[]) { params.push(wanted); filters.push(`t.${column} = ANY ($${params.length})`); return query; },
    order(column: string) { order = ` ORDER BY t.${column}`; return query; },
    then(resolve: (result: { data: unknown[]; error: null }) => unknown, reject: (error: unknown) => unknown) {
      return rows<{ value: unknown }>(`SELECT ${value} AS value FROM ${table} t WHERE ${filters.join(' AND ')}${order}`, params)
        .then(result => ({ data: result.map(row => row.value), error: null })).then(resolve, reject);
    },
  };
  return query;
}

const fromTables = { rpc: async () => ABSENT, from: tableQuery } as unknown as DataSupabaseClient;
const fromFunction = {
  rpc: async (name: string, args: { target_club: string; vote_month: string }) => name === 'club_ranking'
    ? { data: await call('club_ranking($1, $2)', [args.target_club, args.vote_month]), error: null } : ABSENT,
} as unknown as DataSupabaseClient;

const byId = <T extends { id: string }>(list: readonly T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
function normalize(items: RankingItem[]) {
  return JSON.parse(JSON.stringify(items.map(item => ({
    ...item,
    game: Object.fromEntries(CARD_COLUMNS.map(key => [key, item.game[key] ?? null])),
    choiceProfiles: Object.fromEntries(Object.entries(item.choiceProfiles).map(([choice, people]) => [choice, byId(people)])),
    voters: byId(rankingVoters(item)),
  }))));
}

step('club_ranking returns what the tables say under RLS, for every viewer, club and month', async () => {
  const stats = { live: 0, snapshot: 0, empty: 0, withReasons: 0, withCompletions: 0, mine: 0 };
  for (const viewer of VIEWERS) {
    await as(viewer);
    for (const clubId of [w.CLUB, w.OTHER_CLUB]) {
      for (const month of MONTHS) {
        const read = (supabase: DataSupabaseClient) => createDataClient({ supabase, clubId })
          .readRanking({ userId: w.U[viewer], isDemo: false, month, historical: month !== ACTIVE });
        const items = await read(fromFunction);
        assert.deepEqual(normalize(items), normalize(await read(fromTables)), `${viewer} · ${clubId === w.CLUB ? 'club' : 'other club'} · ${month}`);
        stats[!items.length ? 'empty' : month === ACTIVE ? 'live' : 'snapshot'] += 1;
        stats.withReasons += items.filter(item => item.choiceProfiles.would_not_play.some(person => person.reason)).length;
        stats.withCompletions += items.filter(item => item.completedCount > 0).length;
        stats.mine += items.filter(item => item.myChoice).length;
      }
    }
  }
  assert.deepEqual({ live: stats.live, snapshot: stats.snapshot, empty: stats.empty }, { live: 5, snapshot: 4, empty: 39 }, 'only active members read a ranking');
  assert.ok(stats.withReasons > 5 && stats.withCompletions > 5 && stats.mine > 5, JSON.stringify(stats));
});
