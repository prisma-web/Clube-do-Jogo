import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9514);
const db = connect();
const { as, asRoot, attempt: tryQuery, rows, resetLimits, step } = helpers(db, w);
const attempt = async (sql: string, params: unknown[]) => (await tryQuery(sql, params)).error?.message ?? null;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const HASH = 'c'.repeat(64);
const key = (user: string, ext = 'webp', hash = HASH) => `notes/${user}/${hash}.${ext}`;
const NOTE = w.id(601);
const SECOND = w.id(602);

const insertNote = (id: string, body: string, imageKey: string | null, imageDataUrl: string | null = null) =>
  attempt(
    `INSERT INTO game_notes(id, user_id, game_id, body, image_key, image_data_url, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, now(), now())`,
    [id, w.U.C, w.GAMES[0], body, imageKey, imageDataUrl],
  );

before(() => setup(db, w));
after(() => teardown(db));

step('the image checks end up validated against every existing row', async () => {
  await asRoot();
  assert.deepEqual(
    await rows(`SELECT conname, convalidated FROM pg_constraint
                WHERE conname IN ('game_notes_image_key_check', 'cycle_note_snapshots_image_key_check', 'game_notes_check') ORDER BY conname`, []),
    [
      { conname: 'cycle_note_snapshots_image_key_check', convalidated: true },
      { conname: 'game_notes_check', convalidated: true },
      { conname: 'game_notes_image_key_check', convalidated: true },
    ],
  );
});

step('an image key alone is a valid note, and reads back for its author only', async () => {
  await as('C');
  await resetLimits();
  assert.equal(await insertNote(NOTE, '', key(w.U.C)), null);
  assert.deepEqual(await rows('SELECT body, image_key, image_data_url FROM game_notes WHERE id = $1', [NOTE]), [
    { body: '', image_key: key(w.U.C), image_data_url: null },
  ]);
  await as('D');
  assert.equal((await rows('SELECT 1 FROM game_notes WHERE id = $1', [NOTE])).length, 0);
});

step('every extension the notes accept is a valid key', async () => {
  await as('C');
  await resetLimits();
  for (const [index, ext] of ['webp', 'jpg', 'png', 'gif'].entries())
    assert.equal(await insertNote(w.id(610 + index), 'texto', key(w.U.C, ext)), null, ext);
});

step('keys outside the author folder or the key syntax are refused', async () => {
  await as('C');
  await resetLimits();
  for (const bad of [
    key(w.U.D),
    key(w.U.C).replace('notes/', 'NOTES/'),
    `notes/${w.U.C}/../${w.U.D}/${HASH}.webp`,
    `notes/${w.U.C}/${HASH}.webp/../x`,
    `notes/${w.U.C}/${'C'.repeat(64)}.webp`,
    key(w.U.C, 'svg'),
    key(w.U.C, 'webp', 'c'.repeat(63)),
    `avatars/${w.U.C}/${HASH}.webp`,
    `/notes/${w.U.C}/${HASH}.webp`,
    `${key(w.U.C)}\n`,
    'https://example.com/x.webp',
  ]) {
    assert.match((await insertNote(w.id(620), 'texto', bad)) ?? '', /game_notes_image_key_check/, bad);
  }
});

step('a note keeps either the key or the data URL, never both, and never neither without text', async () => {
  await as('C');
  await resetLimits();
  assert.match((await insertNote(NOTE, 'texto', key(w.U.C), PNG)) ?? '', /game_notes_image_key_check/);
  assert.match((await insertNote(NOTE, '  ', null)) ?? '', /game_notes_check/);
  assert.equal(await insertNote(NOTE, '', null, PNG), null, 'legacy image-only notes still save');
});

step('an older app that attaches a data URL to a keyed note replaces the key', async () => {
  await as('C');
  await resetLimits();
  assert.equal(await insertNote(NOTE, 'texto', key(w.U.C)), null);
  assert.equal(await attempt('UPDATE game_notes SET body = $2 WHERE id = $1', [NOTE, 'outro texto']), null);
  assert.deepEqual(await rows('SELECT image_key, image_data_url FROM game_notes WHERE id = $1', [NOTE]), [
    { image_key: key(w.U.C), image_data_url: null },
  ]);
  assert.equal(await attempt('UPDATE game_notes SET image_data_url = $2 WHERE id = $1', [NOTE, PNG]), null);
  assert.deepEqual(await rows('SELECT image_key, image_data_url FROM game_notes WHERE id = $1', [NOTE]), [
    { image_key: null, image_data_url: PNG },
  ]);
});

step('moving a legacy image to a key clears the data URL in one update', async () => {
  await as('C');
  await resetLimits();
  assert.equal(await insertNote(NOTE, '', null, PNG), null);
  await asRoot();
  assert.equal(
    await attempt('UPDATE game_notes SET image_key = $2, image_data_url = NULL WHERE id = $1 AND image_data_url = $3', [NOTE, key(w.U.C), PNG]),
    null,
  );
  assert.deepEqual(await rows('SELECT image_key, octet_length(image_data_url) AS bytes FROM game_notes WHERE id = $1', [NOTE]), [
    { image_key: key(w.U.C), bytes: null },
  ]);
});

step('closing a cycle copies the key and copies the data URL only for legacy notes', async () => {
  await as('C');
  await resetLimits();
  assert.equal(await insertNote(NOTE, '', key(w.U.C)), null);
  assert.equal(await insertNote(SECOND, 'antiga', null, PNG), null);
  await asRoot();
  await db.query("SELECT freeze_scoped_cycle($1, '2026-11', '2026-12')", [w.CLUB]);
  assert.deepEqual(
    await rows('SELECT note_id, body, image_key, image_data_url FROM cycle_note_snapshots WHERE club_id = $1 AND cycle_month = $2 ORDER BY note_id', [w.CLUB, '2026-11']),
    [
      { note_id: NOTE, body: '', image_key: key(w.U.C), image_data_url: null },
      { note_id: SECOND, body: 'antiga', image_key: null, image_data_url: PNG },
    ],
  );
  await as('C');
  assert.equal((await rows('SELECT 1 FROM cycle_note_snapshots WHERE note_id = $1', [NOTE])).length, 1);
  await as('D');
  assert.equal((await rows('SELECT 1 FROM cycle_note_snapshots WHERE note_id = $1', [NOTE])).length, 0);
});

step('snapshot keys follow the same rule as the notes', async () => {
  await asRoot();
  const snapshot = (imageKey: string, imageDataUrl: string | null = null) =>
    attempt(
      `INSERT INTO cycle_note_snapshots(club_id, cycle_month, note_id, user_id, game_id, body, image_key, image_data_url, created_at, updated_at)
       VALUES ($1, '2026-10', $2, $3, $4, '', $5, $6, now(), now())`,
      [w.CLUB, w.id(630), w.U.C, w.GAMES[1], imageKey, imageDataUrl],
    );
  assert.match((await snapshot(key(w.U.D))) ?? '', /cycle_note_snapshots_image_key_check/);
  assert.match((await snapshot(key(w.U.C), PNG)) ?? '', /cycle_note_snapshots_image_key_check/);
  assert.equal(await snapshot(key(w.U.C)), null);
});
