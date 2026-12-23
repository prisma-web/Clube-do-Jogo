import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9803);
const db = connect();
const { as, asService, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const HASH = 'a'.repeat(64);
const md5 = (value: string) => createHash('md5').update(value).digest('hex');
const link = (game: string, hash = HASH, ext = 'webp') => `https://img.example.com/games/${game}/${hash}.${ext}`;

type Game = { id: string; title: string; image_url: string | null };

async function create(title: string, cover: string | null = PNG) {
  await as('C');
  await resetLimits();
  return call<Game>('to_jsonb(create_custom_game($1, $2, NULL, NULL, NULL, $3))', [w.CLUB, title, cover]);
}
const cover = async (id: string) => {
  await asRoot();
  return (await rows<Game>('SELECT image_url FROM games WHERE id = $1', [id]))[0].image_url;
};
const move = (id: string, from: string, to: string) => call<boolean>('link_custom_game_cover($1, $2, $3)', [id, md5(from), to]);

before(async () => {
  await setup(db, w);
  if (process.env.REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261223150000_custom_game_cover_files.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
});
after(() => teardown(db));

step('the service swaps an inline cover for its file; every other column stays', async () => {
  const game = await create('Capa no banco');
  await asRoot();
  const [before] = await rows<Record<string, unknown>>('SELECT * FROM games WHERE id = $1', [game.id]);
  await asService();
  assert.equal(await move(game.id, PNG, link(game.id)), true);
  await asRoot();
  const [moved] = await rows<Record<string, unknown>>('SELECT * FROM games WHERE id = $1', [game.id]);
  assert.deepEqual(moved, { ...before, image_url: link(game.id) });
  await asService();
  assert.equal(await move(game.id, PNG, link(game.id)), false, 'a second run changes nothing');
  await as('D');
  assert.deepEqual(await rows('SELECT image_url FROM games WHERE id = $1', [game.id]), [{ image_url: link(game.id) }], 'members read the link');
});

step('a cover replaced while the file was uploading is kept', async () => {
  const game = await create('Capa trocada');
  await asService();
  assert.equal(await move(game.id, `${PNG}outra`, link(game.id)), false);
  assert.equal(await cover(game.id), PNG);
});

step('only the service links covers, and only to this game\'s content-addressed file', async () => {
  const game = await create('Só o serviço');
  for (const key of ['A', 'B', 'C', 'H'] as const) {
    await as(key);
    const { error } = await attempt('SELECT link_custom_game_cover($1, $2, $3)', [game.id, md5(PNG), link(game.id)]);
    assert.equal(error?.code, '42501', key);
  }
  await as(null);
  assert.equal((await attempt('SELECT link_custom_game_cover($1, $2, $3)', [game.id, md5(PNG), link(game.id)])).error?.code, '42501');
  for (const bad of [
    `http://img.example.com/games/${game.id}/${HASH}.webp`,
    link(w.GAMES[0]),
    link(game.id, 'b'.repeat(63)),
    link(game.id, HASH, 'svg'),
    `${link(game.id)}?x=1`,
    `https://evil example.com/games/${game.id}/${HASH}.webp`,
    PNG,
  ]) {
    await asService();
    assert.equal(await failure('link_custom_game_cover($1, $2, $3)', [game.id, md5(PNG), bad]), 'custom_game_cover_invalid', bad.slice(0, 60));
  }
  assert.equal(await cover(game.id), PNG);
});

step('catalog games are never linked', async () => {
  await asRoot();
  const [{ image_url: before }] = await rows<Game>('SELECT image_url FROM games WHERE id = $1', [w.GAMES[0]]);
  await asService();
  assert.equal(await move(w.GAMES[0], before ?? '', link(w.GAMES[0])), false);
  assert.equal(await cover(w.GAMES[0]), before);
});

step('a member can neither create nor edit a game with a link of their own', async () => {
  const game = await create('Link de fora');
  const other = await create('Outro jogo');
  for (const outside of [link(game.id), `https://evil.example/games/${game.id}/${HASH}.webp`]) {
    await as('C');
    await resetLimits();
    assert.equal((await attempt('SELECT create_custom_game($1, $2, NULL, NULL, NULL, $3)', [w.CLUB, 'Novo', outside])).error?.message, 'custom_game_cover_invalid');
    await resetLimits();
    assert.equal((await attempt('SELECT update_custom_game($1, $2, NULL, NULL, NULL, $3)', [other.id, 'Outro jogo', outside])).error?.message, 'custom_game_cover_invalid');
  }
  assert.equal(await cover(other.id), PNG);
});

step('installed apps keep working: a linked game is edited, gets a new inline cover and loses it', async () => {
  const game = await create('App antigo');
  await asService();
  await move(game.id, PNG, link(game.id));
  await as('C');
  await resetLimits();
  const renamed = await call<Game>('to_jsonb(update_custom_game($1, $2))', [game.id, 'App antigo 2']);
  assert.deepEqual([renamed.title, renamed.image_url], ['App antigo 2', link(game.id)], 'an edit without a cover keeps the link');
  await resetLimits();
  assert.equal((await call<Game>('to_jsonb(update_custom_game($1, $2, NULL, NULL, NULL, $3))', [game.id, 'App antigo 2', PNG])).image_url, PNG);
  await resetLimits();
  assert.equal((await call<Game>("to_jsonb(update_custom_game($1, $2, NULL, NULL, NULL, ''))", [game.id, 'App antigo 2'])).image_url, null);
});
