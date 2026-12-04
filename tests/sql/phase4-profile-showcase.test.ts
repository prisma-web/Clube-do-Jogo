import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { getSelectableThemes } from '@clube-do-jogo/domain';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9402);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const G4 = w.id(205);

before(async () => {
  await setup(db, w);
  if (process.env.PHASE4_REAPPLY === '1') {
    for (const name of ['20261129030000_phase4_profile_showcase.sql', '20261129040000_phase4_backdrop_intensity.sql', '20261203170000_favorite_visibility.sql']) {
      const sql = readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
      await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
    }
  }
  await db.query('INSERT INTO public.games(id, title) VALUES ($1, $2)', [G4, 'Jogo fase 4']);
});
after(() => teardown(db));

step('favorites: five highlights fit, a sixth does not', async () => {
  await as('C');
  await resetLimits();
  const five = [G4, G3, G2, G1, G0];
  assert.deepEqual(
    await call('set_favorite_games($1)', [five]),
    five.map((game_id, index) => ({ game_id, position: index + 1 })),
  );
  assert.equal(await failure('set_favorite_games($1)', [[...five, w.id(999)]]), 'favorites_limit');
  await asRoot();
  assert.match((await attempt('UPDATE favorite_games SET position = 501 WHERE user_id = $1 AND game_id = $2', [w.U.C, G0])).error?.constraint || '', /favorite_games_position_range/);
});

step('favorites: the owner orders all of them and hides some, in one step', async () => {
  const places = () => rows('SELECT game_id, position, hidden FROM favorite_games WHERE user_id = $1 ORDER BY position NULLS LAST, game_id', [w.U.C]);
  await as('C');
  await resetLimits();
  await call('set_favorite_games($1)', [[G0, G1, G2, G3]]);
  await call('arrange_favorite_games($1, $2)', [[G2, w.id(999), G0], [G1]]);
  const arranged = [
    { game_id: G2, position: 1, hidden: false },
    { game_id: G0, position: 3, hidden: false },
    { game_id: G1, position: null, hidden: true },
    { game_id: G3, position: null, hidden: false },
  ];
  assert.deepEqual(await places(), arranged, 'one favorited meanwhile stays visible, one removed meanwhile does not come back');
  assert.equal(await failure('arrange_favorite_games($1, $2)', [[G2, G0], [G0]]), 'favorites_order_invalid', 'shown and hidden at once');
  assert.equal(await failure('arrange_favorite_games($1)', [[G0, null]]), 'favorites_order_invalid');
  assert.equal(await failure('arrange_favorite_games($1)', [Array.from({ length: 501 }, (_, index) => w.id(2000 + index))]), 'favorites_order_invalid');
  assert.deepEqual(await places(), arranged, 'a refused order changes nothing');

  await as('D');
  await resetLimits();
  await call('arrange_favorite_games($1, $2)', [[G1], [G2]]);
  await as('F');
  assert.deepEqual(await rows('SELECT game_id FROM favorite_games WHERE user_id = $1 AND game_id = ANY ($2) ORDER BY game_id', [w.U.C, [G0, G1, G2]]), [
    { game_id: G0 }, { game_id: G2 },
  ], 'a stranger reads what is shown; another account changes nothing');
  await as(null);
  assert.match((await failure('arrange_favorite_games($1)', [[G0]])) || '', /permission denied/);

  await as('C');
  await call('arrange_favorite_games($1)', [[G1, G0]]);
  assert.deepEqual((await places()).slice(0, 2), [{ game_id: G1, position: 1, hidden: false }, { game_id: G0, position: 2, hidden: false }], 'shown again');

  await asRoot();
  const extra = [w.id(206), w.id(207)];
  await db.query('INSERT INTO public.games(id, title) SELECT unnest($1::uuid[]), $2', [extra, 'Jogo além do quinto']);
  await db.query('INSERT INTO favorite_games(user_id, game_id) SELECT $1, unnest($2::uuid[])', [w.U.C, [G4, ...extra]]);
  await as('C');
  await resetLimits();
  await call('arrange_favorite_games($1)', [[G0, G1, G2, G3, G4, ...extra]]);
  await call('set_favorite_games($1)', [[extra[1], G0]]);
  assert.deepEqual((await places()).filter(({ position }) => position), [
    { game_id: extra[1], position: 1, hidden: false },
    { game_id: G0, position: 2, hidden: false },
    { game_id: extra[0], position: 6, hidden: false },
  ], 'an old tab that saves five places keeps the order after them');
});

step('backdrop: the owner sets games and tone; co-members read them; nobody else writes them', async () => {
  await as('C');
  const { rows: saved } = await attempt(
    'UPDATE profiles SET backdrop_game_ids = $2, backdrop_tone = $3 WHERE id = $1 RETURNING backdrop_game_ids, backdrop_tone',
    [w.U.C, [G2, G0], 'teal'],
  );
  assert.deepEqual(saved, [{ backdrop_game_ids: [G2, G0], backdrop_tone: 'teal' }]);
  await as('D');
  assert.deepEqual(await rows('SELECT backdrop_game_ids, backdrop_tone FROM profiles WHERE id = $1', [w.U.C]), [
    { backdrop_game_ids: [G2, G0], backdrop_tone: 'teal' },
  ], 'a co-member reads it like the name');
  const { rows: other } = await attempt('UPDATE profiles SET backdrop_tone = $2 WHERE id = $1 RETURNING id', [w.U.C, 'red']);
  assert.equal(other.length, 0, 'nobody else can change it');
  await as('F');
  assert.equal((await rows('SELECT 1 FROM profiles WHERE id = $1', [w.U.C])).length, 0, 'a stranger does not see the profile');
});

step('backdrop: tone is a palette key and at most five games, no nulls', async () => {
  await as('C');
  for (const [value, label] of [['#ff0000', 'a raw color'], ['Red', 'upper case'], ['a'.repeat(30), 'too long']] as const) {
    const { error } = await attempt('UPDATE profiles SET backdrop_tone = $2 WHERE id = $1', [w.U.C, value]);
    assert.equal(error?.constraint, 'profiles_backdrop_tone_key', label);
  }
  let { error } = await attempt('UPDATE profiles SET backdrop_game_ids = $2 WHERE id = $1', [w.U.C, [G0, G1, G2, G3, G4, w.id(998)]]);
  assert.equal(error?.constraint, 'profiles_backdrop_games_limit');
  ({ error } = await attempt('UPDATE profiles SET backdrop_game_ids = ARRAY[$2::uuid, NULL] WHERE id = $1', [w.U.C, G0]));
  assert.equal(error?.constraint, 'profiles_backdrop_games_limit');
  const { rows: cleared } = await attempt('UPDATE profiles SET backdrop_game_ids = NULL, backdrop_tone = NULL WHERE id = $1 RETURNING backdrop_tone', [w.U.C]);
  assert.deepEqual(cleared, [{ backdrop_tone: null }], 'back to the defaults');
});

step('backdrop: framing is one small object per profile, readable like the rest', async () => {
  await as('C');
  const framing = { [G0]: { x: 0.2, y: 0.7, zoom: 1.6 } };
  const { rows: saved } = await attempt('UPDATE profiles SET backdrop_framing = $2 WHERE id = $1 RETURNING backdrop_framing', [w.U.C, framing]);
  assert.deepEqual(saved, [{ backdrop_framing: framing }]);
  await as('D');
  assert.deepEqual(await rows('SELECT backdrop_framing FROM profiles WHERE id = $1', [w.U.C]), [{ backdrop_framing: framing }]);
  await as('C');
  let { error } = await attempt('UPDATE profiles SET backdrop_framing = $2 WHERE id = $1', [w.U.C, JSON.stringify([1, 2])]);
  assert.equal(error?.constraint, 'profiles_backdrop_framing_shape', 'not an object');
  ({ error } = await attempt('UPDATE profiles SET backdrop_framing = $2 WHERE id = $1', [w.U.C, { pad: 'x'.repeat(5000) }]));
  assert.equal(error?.constraint, 'profiles_backdrop_framing_shape', 'too large');
});

step('backdrop: intensity is 0 to 100 or the default, set by the owner only', async () => {
  await as('C');
  const { rows: saved } = await attempt('UPDATE profiles SET backdrop_intensity = 35 WHERE id = $1 RETURNING backdrop_intensity', [w.U.C]);
  assert.deepEqual(saved, [{ backdrop_intensity: 35 }]);
  for (const value of [-1, 101]) {
    const { error } = await attempt('UPDATE profiles SET backdrop_intensity = $2 WHERE id = $1', [w.U.C, value]);
    assert.equal(error?.constraint, 'profiles_backdrop_intensity_range', String(value));
  }
  await as('D');
  assert.deepEqual(await rows('SELECT backdrop_intensity FROM profiles WHERE id = $1', [w.U.C]), [{ backdrop_intensity: 35 }], 'a co-member reads it');
  assert.equal((await attempt('UPDATE profiles SET backdrop_intensity = 0 WHERE id = $1 RETURNING id', [w.U.C])).rows.length, 0, 'nobody else writes it');
  await as('C');
  assert.equal((await attempt('UPDATE profiles SET backdrop_intensity = NULL WHERE id = $1 RETURNING id', [w.U.C])).rows.length, 1, 'back to the default');
});

step('backdrop: members cannot touch columns outside their grants', async () => {
  await as('C');
  const { error } = await attempt('UPDATE profiles SET updated_at = now() WHERE id = $1', [w.U.C]);
  assert.equal(error?.code, '42501');
});

step('profile theme: only available themes, shown to everyone, and off for all with one setting', async () => {
  const card = () => call<{ profile_theme: string | null; profile_themes: boolean }>('public_profile($1)', [w.U.C]);
  await as('C');
  await resetLimits();
  for (const theme of getSelectableThemes([])) assert.equal(await failure('set_profile_theme($1)', [theme.id]), null, theme.id);
  assert.equal(await failure('set_profile_theme($1)', ['cosmic-campfire']), 'profile_theme_unavailable');
  assert.equal(await failure('set_profile_theme($1)', ['unknown']), 'profile_theme_unavailable');
  assert.match((await attempt("UPDATE profiles SET profile_theme = 'cosmic-campfire' WHERE id = $1", [w.U.C])).error?.message || '', /permission denied/);
  await call('set_profile_theme($1)', ['deluxe']);

  await as(null);
  assert.match((await attempt("SELECT set_profile_theme('deluxe')")).error?.message || '', /permission denied/);
  const shown = await card();
  assert.deepEqual([shown.profile_theme, shown.profile_themes], ['deluxe', true]);

  await asRoot();
  await db.query('UPDATE platform_settings SET profile_themes = false');
  await as(null);
  const off = await card();
  assert.deepEqual([off.profile_theme, off.profile_themes], [null, false]);
  await as('C');
  assert.equal(await failure('set_profile_theme($1)', ['retro-tech']), 'profile_themes_off');
  assert.match((await attempt('UPDATE platform_settings SET profile_themes = true')).error?.message || '', /permission denied/);

  await asRoot();
  await db.query('UPDATE platform_settings SET profile_themes = true');
  assert.equal((await card()).profile_theme, 'deluxe', 'the choice was kept');
  const reward = await rows<{ id: string }>(
    `INSERT INTO club_rewards (club_id, club_month, code, kind, name, theme_id) VALUES ($1, '2031-01', 'teste-tema-perfil', 'theme', 'Tema', 'cosmic-campfire') RETURNING id`, [w.CLUB]);
  await db.query('INSERT INTO user_reward_grants (user_id, reward_id) VALUES ($1, $2)', [w.U.C, reward[0].id]);
  await as('C');
  await call('set_profile_theme($1)', ['cosmic-campfire']);
  await call('set_profile_theme($1)', [null]);
  assert.equal((await card()).profile_theme, null);
});
