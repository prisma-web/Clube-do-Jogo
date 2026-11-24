// Phase 4 (supabase/migrations/20261129010000_phase4_club_pictures.sql): the club's placeholder art,
// its picture (set_club_picture) and the cards of the clubs page (my_club_cards).
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/phase4-club-pictures.test.ts
// PHASE4_REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9401);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0] = w.GAMES;
// The smallest valid PNG, as the app sends it (a base64 data URL).
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const stamp = async (club = w.CLUB) => {
  await asRoot();
  return (await rows<{ at: Date | null }>('SELECT picture_updated_at AS at FROM club_settings WHERE club_id = $1', [club]))[0].at;
};

before(async () => {
  await setup(db, w);
  if (process.env.PHASE4_REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261129010000_phase4_club_pictures.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
});
after(() => teardown(db));

step('art: admins pick one of the set, members cannot', async () => {
  await as('B');
  const { rows: changed } = await attempt('UPDATE club_settings SET art = 3 WHERE club_id = $1 RETURNING art', [w.CLUB]);
  assert.deepEqual(changed, [{ art: 3 }]);
  const { error } = await attempt('UPDATE club_settings SET art = 40 WHERE club_id = $1', [w.CLUB]);
  assert.equal(error?.constraint, 'club_settings_art_range');
  await as('B');
  assert.equal((await attempt('UPDATE club_settings SET art = NULL WHERE club_id = $1 RETURNING art', [w.CLUB])).rows.length, 1, 'back to automatic');
  await as('C');
  assert.equal((await attempt('UPDATE club_settings SET art = 1 WHERE club_id = $1 RETURNING art', [w.CLUB])).rows.length, 0, 'a member cannot');
});

step('picture: only admins and owners set it, members of the club read it', async () => {
  for (const key of ['C', 'E', 'F', 'G', 'H'] as const) {
    await as(key);
    assert.equal(await failure('set_club_picture($1, $2)', [w.CLUB, PNG]), 'club_admin_required', key);
  }
  await as('B');
  await resetLimits();
  const at = await call<Date>('set_club_picture($1, $2)', [w.CLUB, PNG]);
  assert.ok(at instanceof Date);
  assert.equal((await stamp())?.toISOString(), at.toISOString(), 'the settings carry the new stamp');

  await as('C');
  assert.deepEqual(await rows('SELECT image_data_url FROM club_pictures WHERE club_id = $1', [w.CLUB]), [{ image_data_url: PNG }]);
  for (const key of ['F', 'H', 'E'] as const) {
    await as(key);
    assert.equal((await rows('SELECT 1 FROM club_pictures WHERE club_id = $1', [w.CLUB])).length, 0, key);
  }

  await as('A');
  await resetLimits();
  assert.equal(await call('set_club_picture($1, NULL)', [w.CLUB]), null, 'the owner removes it');
  assert.equal(await stamp(), null);
  await asRoot();
  assert.equal((await rows('SELECT 1 FROM club_pictures WHERE club_id = $1', [w.CLUB])).length, 0);
});

step('picture: PNG, JPEG or WebP data URLs within the size limit', async () => {
  for (const bad of [
    'https://example.com/picture.png',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    'data:image/png;base64,not base64!',
    `data:image/webp;base64,${'A'.repeat(600_000)}`,
  ]) {
    await as('B');
    await resetLimits();
    const { error } = await attempt('SELECT set_club_picture($1, $2)', [w.CLUB, bad]);
    assert.equal(error?.constraint, 'club_pictures_image_valid', bad.slice(0, 40));
  }
});

step('picture: no direct writes; the stamp only follows set_club_picture', async () => {
  await as('B');
  const insert = await attempt('INSERT INTO club_pictures(club_id, image_data_url) VALUES ($1, $2)', [w.CLUB, PNG]);
  assert.equal(insert.error?.code, '42501');
  await as('B');
  await attempt("UPDATE club_settings SET picture_updated_at = now() WHERE club_id = $1", [w.CLUB]);
  assert.equal(await stamp(), null, 'a settings update keeps the stamp');
});

step('my_club_cards: members, people, the cycle game and the progress of each club of the caller', async () => {
  await asRoot();
  await db.query("INSERT INTO game_progress(user_id, game_id, status) VALUES ($1, $3, 'started'), ($2, $3, 'finished')", [w.U.C, w.U.A, G0]);
  // A shares the library with the club: C sees A's progress; D keeps it private.
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = $1", [w.U.A]);
  await as('C');
  type Card = { club_id: string; members: number; people: Array<{ id: string; name: string }>; cycle: { month: string; game: { id: string; title: string } | null } | null; playing: number; finished: number };
  const cards = await call<Card[]>('my_club_cards()');
  assert.equal(cards.length, 1);
  const [card] = cards;
  assert.equal(card.club_id, w.CLUB);
  assert.equal(card.members, 4, 'active members only');
  assert.equal(card.people.length, 4);
  assert.equal(card.people.at(-1)?.id, w.U.C, 'the caller comes last');
  assert.deepEqual(card.cycle && { month: card.cycle.month, game: card.cycle.game?.id }, { month: '2026-11', game: G0 });
  assert.equal(card.playing, 1);
  assert.equal(card.finished, 1);

  await as('H');
  assert.deepEqual((await call<Card[]>('my_club_cards()')).map((item) => item.club_id), [w.OTHER_CLUB]);
  await as('F');
  assert.deepEqual(await call('my_club_cards()'), []);
});
