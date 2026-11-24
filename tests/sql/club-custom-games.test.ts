// Club custom games (supabase/migrations/20261130050000_club_custom_games.sql): games a club adds
// for itself, their scope and visibility, and the promotion pipeline (suggestions and merge).
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/club-custom-games.test.ts
// CUSTOM_GAMES_REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9601);
const db = connect();
const { as, asService, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1] = w.GAMES;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const LIST = w.id(501);

type Game = { id: string; title: string; custom_club_id: string | null; created_by: string | null; merged_into: string | null };

/** Creates a custom game as `key` in `club` and returns it. */
async function create(key: UserKey, title: string, club = w.CLUB, extra: { year?: number; platform?: string; description?: string; cover?: string } = {}) {
  await as(key);
  await resetLimits();
  return call<Game>('to_jsonb(create_custom_game($1, $2, $3, $4, $5, $6))', [
    club, title, extra.year ?? null, extra.platform ?? null, extra.description ?? null, extra.cover ?? null]);
}
const visible = async (key: UserKey, id: string) => {
  await as(key);
  return (await rows('SELECT 1 FROM games WHERE id = $1', [id])).length === 1;
};
/** Every reference to a game over every games FK (root: no RLS). */
const references = async (id: string) => {
  await asRoot();
  return Number(await call('private.game_reference_count($1)', [id]));
};

before(async () => {
  await setup(db, w);
  if (process.env.CUSTOM_GAMES_REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261130050000_club_custom_games.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
  // C is also in the other club (with H) and shares the library with co-members there, so H can
  // read C's library: the case where a club-private title could leak through a personal row.
  await asRoot();
  await db.query("INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [w.OTHER_CLUB, w.U.C]);
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id IN ($1, $2)", [w.U.C, w.U.D]);
});
after(() => teardown(db));

step('create: active members add games to their own club only', async () => {
  const game = await create('C', '  Jogo   Caseiro ', w.CLUB, { year: 2003, platform: 'PS2', description: 'Feito por um amigo.', cover: PNG });
  assert.equal(game.title, 'Jogo Caseiro', 'spaces are normalized');
  assert.equal(game.custom_club_id, w.CLUB);
  assert.equal(game.created_by, w.U.C);
  assert.deepEqual((game as unknown as { platforms: string[] }).platforms, ['PS2']);
  for (const key of ['E', 'F', 'G', 'H'] as const) {
    await as(key);
    assert.equal(await failure('create_custom_game($1, $2)', [w.CLUB, 'Outro']), 'club_member_required', key);
  }
  const again = await create('D', 'jogo caseiro');
  assert.equal(again.id, game.id, 'the same title (any case) returns the existing game');
  await as('C');
  const { error } = await attempt("INSERT INTO games(title, custom_club_id) VALUES ('Direto', $1)", [w.CLUB]);
  assert.ok(error, 'no direct writes to games');
  await asRoot();
  assert.deepEqual(await rows("SELECT action FROM club_audit_events WHERE club_id = $1 AND action LIKE 'custom_game.%'", [w.CLUB]),
    [{ action: 'custom_game.create' }]);
});

step('create: input is validated', async () => {
  await as('C');
  for (const [args, hint] of [
    [[w.CLUB, '   ', null, null, null, null], 'Dê um nome'],
    [[w.CLUB, 'x'.repeat(121), null, null, null, null], '120'],
    [[w.CLUB, 'Ok', 1900, null, null, null], 'ano'],
    [[w.CLUB, 'Ok', null, 'p'.repeat(61), null, null], '60'],
    [[w.CLUB, 'Ok', null, null, 'd'.repeat(1001), null], '1000'],
  ] as const) {
    await resetLimits();
    const { error } = await attempt('SELECT create_custom_game($1, $2, $3, $4, $5, $6)', [...args]);
    assert.equal(error?.message, 'custom_game_invalid');
    assert.match(String(error?.hint), new RegExp(hint));
  }
  for (const cover of ['https://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', `data:image/webp;base64,${'A'.repeat(200_000)}`]) {
    await resetLimits();
    const { error } = await attempt('SELECT create_custom_game($1, $2, NULL, NULL, NULL, $3)', [w.CLUB, 'Com capa', cover]);
    assert.equal(error?.constraint, 'games_custom_fields', cover.slice(0, 30));
  }
});

step('visibility: members of the club see a custom game, nobody else does; catalog games are unchanged', async () => {
  const game = await create('C', 'Só do clube');
  for (const key of ['A', 'B', 'C', 'D'] as const) assert.equal(await visible(key, game.id), true, key);
  for (const key of ['E', 'F', 'G', 'H'] as const) assert.equal(await visible(key, game.id), false, key);
  for (const key of ['A', 'E', 'F', 'H'] as const) assert.equal(await visible(key, G0), true, `catalog for ${key}`);
  await as(null);
  // Signed out reads the catalog (20261130060000_public_profiles.sql), never a club custom game.
  assert.deepEqual((await attempt('SELECT 1 FROM games WHERE id = $1', [game.id])).rows, [], 'anon reads no custom game');
  assert.equal((await attempt('SELECT 1 FROM games WHERE id = $1', [G0])).rows.length, 1, 'anon reads the catalog');
  await asRoot();
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [w.CLUB]);
  assert.equal(await visible('C', game.id), false, 'an archived club hides its games');
});

step('scope: club rows only in the owning club, personal rows only for its members', async () => {
  const game = await create('C', 'Escopo');
  // Votes (next month votes for the active 2026-11 cycle).
  await as('C');
  assert.equal((await attempt("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')",
    [w.U.C, w.CLUB, game.id])).error, null);
  await as('H');
  const vote = await attempt("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')",
    [w.U.H, w.OTHER_CLUB, game.id]);
  assert.equal(vote.error?.message, 'custom_game_scope');
  await as('C');
  assert.equal((await attempt("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')",
    [w.U.C, w.OTHER_CLUB, game.id])).error?.message, 'custom_game_scope', 'a member of both clubs cannot carry it over');
  // The cycle game.
  await as('B');
  await call('set_scoped_club_game($1, $2, $3)', [w.CLUB, game.id, 'current']);
  await asRoot();
  assert.deepEqual(await rows("SELECT game_id FROM club_cycles WHERE club_id = $1 AND status = 'active'", [w.CLUB]), [{ game_id: game.id }]);
  await as('H');
  assert.equal(await failure('set_scoped_club_game($1, $2, $3)', [w.OTHER_CLUB, game.id, 'current']), 'custom_game_scope');
  // Legacy and catalog tables never take one.
  await asRoot();
  assert.equal((await attempt("INSERT INTO club_months(month, game_id, status) VALUES ('2031-01', $1, 'active')", [game.id])).error?.message, 'custom_game_scope');
  assert.equal((await attempt('INSERT INTO catalog_game_links(catalog_id, game_id) VALUES ($1, $2)', [w.id(777), game.id])).error?.message, 'custom_game_scope');
  // Personal rows: members yes, others no.
  await as('D');
  assert.equal((await attempt("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'playing')", [w.U.D, game.id])).error, null);
  for (const key of ['F', 'H'] as const) {
    await as(key);
    assert.equal((await attempt("INSERT INTO game_logs(user_id, game_id, played_on, visibility) VALUES ($1, $2, current_date, 'public')",
      [w.U[key], game.id])).error?.message, 'custom_game_scope', key);
    assert.equal((await attempt('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U[key], game.id])).error?.message, 'custom_game_scope', key);
  }
});

step('diary: entries about a club-private game are hidden from people outside the club', async () => {
  const game = await create('C', 'Diário privado');
  await as('C');
  await db.query("INSERT INTO game_logs(user_id, game_id, played_on, visibility, review) VALUES ($1, $2, current_date, 'public', 'Ótimo'), ($1, $3, current_date, 'public', 'Bom')",
    [w.U.C, game.id, G0]);
  await db.query("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'finished'), ($1, $3, 'finished') ON CONFLICT (user_id, game_id) DO UPDATE SET status = EXCLUDED.status",
    [w.U.C, game.id, G0]);
  await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $2), ($1, $3)', [w.U.C, game.id, G0]);
  await db.query("INSERT INTO game_lists(id, owner_id, title, visibility) VALUES ($1, $2, 'Pública', 'public')", [LIST, w.U.C]);
  await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2), ($1, $3)', [LIST, game.id, G0]);
  const seen = async (key: UserKey) => {
    await as(key);
    const ids = async (sql: string) => (await rows<{ game_id: string }>(sql, [w.U.C])).map(r => r.game_id).sort();
    return {
      logs: await ids('SELECT game_id FROM game_logs WHERE user_id = $1'),
      statuses: await ids('SELECT game_id FROM game_statuses WHERE user_id = $1'),
      favorites: await ids('SELECT game_id FROM favorite_games WHERE user_id = $1'),
      items: (await rows<{ game_id: string }>('SELECT game_id FROM game_list_items WHERE list_id = $1', [LIST])).map(r => r.game_id).sort(),
      embedded: (await rows<{ title: string | null }>('SELECT g.title FROM game_logs l LEFT JOIN games g ON g.id = l.game_id WHERE l.user_id = $1', [w.U.C]))
        .map(r => r.title),
    };
  };
  const both = [game.id, G0].sort();
  const self = await seen('C');
  assert.deepEqual([self.logs, self.statuses, self.favorites, self.items], [both, both, both, both], 'the author sees everything');
  const member = await seen('D');
  assert.deepEqual([member.logs, member.statuses, member.favorites, member.items], [both, both, both, both], 'a club co-member too');
  // H shares the other club with C (library visible) and reads public logs and lists: only the catalog game.
  for (const key of ['H', 'F'] as const) {
    const outsider = await seen(key);
    assert.deepEqual(outsider.logs, [G0], `${key} logs`);
    assert.deepEqual(outsider.items, [G0], `${key} list items`);
    assert.ok(!outsider.embedded.includes('Diário privado'), `${key} never reads the title`);
  }
  const h = await seen('H');
  assert.deepEqual([h.statuses, h.favorites], [[G0], [G0]], 'library rows of the shared club');
  await as('H');
  const feed = await call<Array<{ game?: { title?: string } }>>('friend_activity()').catch(() => []);
  assert.ok(!JSON.stringify(feed).includes('Diário privado'));
});

step('ex-members keep their own history; others lose access', async () => {
  const game = await create('C', 'Histórico');
  await as('D');
  await db.query("INSERT INTO game_logs(user_id, game_id, played_on, visibility) VALUES ($1, $2, current_date, 'private')", [w.U.D, game.id]);
  await asRoot();
  await db.query("UPDATE club_memberships SET status = 'left' WHERE club_id = $1 AND user_id IN ($2, $3)", [w.CLUB, w.U.D, w.U.A]);
  assert.equal(await visible('D', game.id), true, 'D logged it: the diary keeps its game');
  assert.equal(await visible('A', game.id), false, 'A never used it');
  await as('D');
  assert.equal((await rows('SELECT g.title FROM game_logs l JOIN games g ON g.id = l.game_id WHERE l.user_id = $1', [w.U.D]))[0]?.title, 'Histórico');
});

step('edit and delete: creator or admins; a used game cannot be deleted', async () => {
  const game = await create('C', 'Editável');
  await as('D');
  await resetLimits();
  assert.equal(await failure("update_custom_game($1, 'Outro nome')", [game.id]), 'custom_game_edit_denied');
  assert.equal(await failure('delete_custom_game($1)', [game.id]), 'custom_game_edit_denied');
  await as('H');
  assert.equal(await failure("update_custom_game($1, 'Outro nome')", [game.id]), 'custom_game_not_found', 'outsiders cannot tell it exists');
  await as('C');
  await resetLimits();
  const edited = await call<Game & { release_year: number; image_url: string | null }>(
    "to_jsonb(update_custom_game($1, 'Editado', 1999, 'PC', 'Nova descrição', $2))", [game.id, PNG]);
  assert.equal(edited.title, 'Editado');
  assert.equal(edited.image_url, PNG);
  await as('B');
  await resetLimits();
  const kept = await call<{ image_url: string | null }>("to_jsonb(update_custom_game($1, 'Editado', 1999, 'PC'))", [game.id]);
  assert.equal(kept.image_url, PNG, 'NULL cover keeps it');
  await resetLimits();
  const removed = await call<{ image_url: string | null }>("to_jsonb(update_custom_game($1, 'Editado', 1999, 'PC', NULL, ''))", [game.id]);
  assert.equal(removed.image_url, null, "'' removes it");
  const other = await create('C', 'Segundo');
  await as('C');
  await resetLimits();
  const clash = await attempt("SELECT update_custom_game($1, 'editado')", [other.id]);
  assert.match(String(clash.error?.hint), /já tem/);
  // In use: a status is enough.
  await db.query("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'want')", [w.U.C, game.id]);
  assert.equal(await failure('delete_custom_game($1)', [game.id]), 'custom_game_in_use');
  await as('B');
  await call('delete_custom_game($1)', [other.id]);
  await asRoot();
  assert.equal((await rows('SELECT 1 FROM games WHERE id = $1', [other.id])).length, 0);
});

step('custom rows are write-protected outside their functions', async () => {
  const game = await create('C', 'Protegido');
  await asService();
  assert.equal((await attempt("UPDATE games SET title = 'Hack' WHERE id = $1", [game.id])).error?.message, 'custom_game_scope');
  assert.equal((await attempt('UPDATE games SET custom_club_id = $1 WHERE id = $2', [w.CLUB, G0])).error?.message, 'custom_game_scope');
  assert.equal((await attempt('DELETE FROM games WHERE id = $1', [game.id])).error?.message, 'custom_game_scope');
  const projected = await attempt('SELECT project_catalog_game($1)', [{ id: game.id, revision: 1, title: 'Catálogo' }]);
  assert.ok(projected.error, 'a catalog projection never overwrites a custom game');
});

step('suggestions: grouped by title across clubs, service role only', async () => {
  const a = await create('C', 'Pedido: Raro!', w.CLUB, { year: 2001, platform: 'GBA' });
  const b = await create('H', 'pedido raro', w.OTHER_CLUB, { platform: 'GBC' });
  await create('C', 'Só um clube');
  await as('C');
  await db.query("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.U.C, w.CLUB, a.id]);
  await as('D');
  await db.query("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.U.D, w.CLUB, a.id]);
  for (const key of ['A', 'C'] as const) {
    await as(key);
    assert.match(String(await failure('custom_game_suggestions()')), /permission denied/);
  }
  await asService();
  const list = await rows<{ title_key: string; title: string; clubs: number; votes: number; people: number; demand: number; platforms: string[]; custom_game_ids: string[]; release_year: number | null }>(
    "SELECT * FROM custom_game_suggestions() WHERE title_key IN ('pedido raro', 'só um clube')");
  assert.equal(list[0].title_key, 'pedido raro', 'two clubs come first');
  assert.equal(list[0].title, 'Pedido: Raro!');
  assert.equal(list[0].clubs, 2);
  assert.equal(list[0].votes, 2);
  assert.equal(list[0].people, 2);
  assert.equal(list[0].release_year, 2001);
  assert.deepEqual(list[0].platforms, ['GBA', 'GBC']);
  assert.deepEqual(list[0].custom_game_ids.sort(), [a.id, b.id].sort());
  assert.equal(list[0].demand, 2 * 100 + 2 * 5 + 2);
  assert.equal(list[1].clubs, 1);
});

step('merge: every reference moves to the official game, nothing is lost, the club data stays scoped', async () => {
  const game = await create('C', 'Será oficial');
  const official = G1;
  // References of every kind to the custom game.
  await as('B');
  const select = await call<{ undo_event_id: string }>('set_scoped_club_game($1, $2, $3)', [w.CLUB, game.id, 'current']);
  for (const key of ['C', 'D'] as const) {
    await as(key);
    await resetLimits();
    await db.query("INSERT INTO votes(user_id, club_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.U[key], w.CLUB, game.id]);
    await db.query("INSERT INTO game_logs(user_id, game_id, played_on, visibility, rating) VALUES ($1, $2, current_date, 'followers', 8)", [w.U[key], game.id]);
    await db.query('INSERT INTO game_notes(user_id, game_id, body) VALUES ($1, $2, $3)', [w.U[key], game.id, `nota de ${key}`]);
    await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $2)', [w.U[key], game.id]);
  }
  await as('C');
  await resetLimits();
  await db.query("INSERT INTO club_comments(user_id, club_id, game_id, club_month, body) VALUES ($1, $2, $3, '2026-11', 'Que jogo!')", [w.U.C, w.CLUB, game.id]);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2)', [w.U.C, game.id]);
  await db.query("INSERT INTO game_lists(id, owner_id, title) VALUES ($1, $2, 'Lista')", [LIST, w.U.C]);
  await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [LIST, game.id]);
  await asRoot();
  await db.query('UPDATE profiles SET backdrop_game_ids = ARRAY[$1::uuid] WHERE id = $2', [game.id, w.U.C]);
  await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, playtime_points, rating_multiplier, total_points)
    VALUES ($1, '2026-10', '2026-11', $2, 1, 0, 1, 0)`, [w.CLUB, game.id]);
  await db.query("INSERT INTO cycle_progress_snapshots(club_id, cycle_month, game_id, user_id, status) VALUES ($1, '2026-10', $2, $3, 'finished')", [w.CLUB, game.id, w.U.C]);
  // Duplicates: D already had the official game in the backlog and a newer status on it; C an older one.
  await db.query("INSERT INTO game_statuses(user_id, game_id, status, updated_at) VALUES ($1, $2, 'playing', now() - interval '1 day')", [w.U.D, game.id]);
  await db.query("INSERT INTO game_statuses(user_id, game_id, status, updated_at) VALUES ($1, $2, 'finished', now())", [w.U.D, official]);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [w.U.D, official]);
  await db.query('INSERT INTO backlogs(user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [w.U.D, game.id]);
  await db.query('UPDATE favorite_games SET position = 1 WHERE user_id = $1 AND game_id = $2', [w.U.D, game.id]);
  await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $2)', [w.U.D, official]);

  const before = { custom: await references(game.id), official: await references(official) };

  for (const key of ['B', 'C'] as const) {
    await as(key);
    assert.match(String(await failure('merge_custom_game($1, $2)', [game.id, official])), /permission denied/, key);
  }
  await asService();
  const result = await call<{ moved: Record<string, number>; deduplicated: number; remaining: number }>('merge_custom_game($1, $2)', [game.id, official]);
  assert.equal(result.remaining, 0);
  assert.equal(await references(game.id), 0, 'nothing points at the custom game');
  // Every reference arrived (+1: the merged row itself points at the official game).
  assert.equal(await references(official), before.official + before.custom - result.deduplicated + 1);
  assert.ok(result.deduplicated >= 3, 'D: backlog, status and favorite were duplicates');
  for (const key of ['votes.game_id', 'club_cycles.game_id', 'club_comments.game_id', 'game_logs.game_id', 'game_notes.game_id',
    'ranking_snapshots.game_id', 'cycle_progress_snapshots.game_id', 'game_list_items.game_id', 'profiles.backdrop_game_ids'])
    assert.ok(result.moved[key] > 0, key);

  await asRoot();
  assert.deepEqual(await rows('SELECT merged_into, custom_club_id FROM games WHERE id = $1', [game.id]), [{ merged_into: official, custom_club_id: w.CLUB }], 'kept for audit');
  assert.deepEqual(await rows('SELECT status FROM game_statuses WHERE user_id = $1 AND game_id = $2', [w.U.D, official]), [{ status: 'finished' }], 'the newer status stays');
  assert.deepEqual(await rows('SELECT position FROM favorite_games WHERE user_id = $1 AND game_id = $2', [w.U.D, official]), [{ position: 1 }], 'the showcase slot moves');
  assert.deepEqual(await rows('SELECT backdrop_game_ids FROM profiles WHERE id = $1', [w.U.C]), [{ backdrop_game_ids: [official] }]);
  const change = await rows<{ after_cycle: { game_id: string } }>('SELECT after_cycle FROM club_cycle_changes WHERE id = $1', [select.undo_event_id]);
  assert.equal(change[0].after_cycle.game_id, official, 'undo records point at the official game');
  assert.deepEqual(await rows("SELECT count(*)::int AS off FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'O'"), [{ off: 0 }], 'triggers are back on');

  // Club data stays in the club: votes and comments are still invisible outside it.
  await as('H');
  assert.equal((await rows('SELECT 1 FROM votes WHERE game_id = $1', [official])).length, 0);
  assert.equal((await rows('SELECT 1 FROM club_comments WHERE game_id = $1', [official])).length, 0);
  assert.equal(await visible('H', game.id), false, 'the merged custom row stays private');
  assert.equal(await visible('H', official), true);
  await as('C');
  assert.equal((await rows('SELECT 1 FROM votes WHERE game_id = $1 AND club_id = $2', [official, w.CLUB])).length, 2);
  assert.deepEqual(await rows('SELECT merged_into FROM games WHERE id = $1', [game.id]), [{ merged_into: official }], 'members can follow the redirect');

  // The merged game takes no new rows, and a second merge is a no-op.
  await as('C');
  assert.equal((await attempt("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, 'want')", [w.U.C, game.id])).error?.message, 'custom_game_merged');
  await resetLimits();
  assert.equal(await failure("update_custom_game($1, 'X')", [game.id]), 'custom_game_merged');
  await asService();
  assert.equal((await call<{ already_merged: boolean }>('merge_custom_game($1, $2)', [game.id, official])).already_merged, true);
});

step('merge: a frozen snapshot with both games aborts and changes nothing', async () => {
  const game = await create('C', 'Conflito');
  await asRoot();
  for (const id of [game.id, G1])
    await db.query(`INSERT INTO ranking_snapshots(club_id, voting_month, target_month, game_id, position, playtime_points, rating_multiplier, total_points)
      VALUES ($1, '2026-09', '2026-10', $2, 1, 0, 1, 0)`, [w.CLUB, id]);
  const before = await references(game.id);
  await asService();
  assert.equal(await failure('merge_custom_game($1, $2)', [game.id, G1]), 'custom_game_merge_conflict');
  assert.equal(await references(game.id), before);
  await asService();
  assert.equal(await failure('merge_custom_game($1, $2)', [G0, G1]), 'custom_game_not_found', 'the source must be custom');
  const other = await create('C', 'Outro custom');
  await asService();
  assert.equal(await failure('merge_custom_game($1, $2)', [game.id, other.id]), 'custom_game_invalid', 'the target must be a catalog game');
});
