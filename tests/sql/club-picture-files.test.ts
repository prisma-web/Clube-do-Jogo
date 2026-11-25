// Club pictures as files (supabase/migrations/20261130090000_club_picture_files.sql):
// set_club_picture_url stores the public URL of a file under clubs/<club-id>/, exactly one of
// image_url and image_data_url is set, and set_club_picture (data URL / NULL) still works.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/club-picture-files.test.ts
// REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9402);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, resetLimits, step } = helpers(db, w);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const HASH = 'a'.repeat(64);
const fileUrl = (club: string, hash = HASH, ext = 'webp') => `https://clubedojogo-img.example.com/clubs/${club}/${hash}.${ext}`;

const stored = async () => {
  await asRoot();
  return rows<{ image_url: string | null; image_data_url: string | null }>(
    'SELECT image_url, image_data_url FROM club_pictures WHERE club_id = $1',
    [w.CLUB],
  );
};
const stamp = async () => {
  await asRoot();
  return (await rows<{ at: Date | null }>('SELECT picture_updated_at AS at FROM club_settings WHERE club_id = $1', [w.CLUB]))[0].at;
};

before(async () => {
  await setup(db, w);
  if (process.env.REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261130090000_club_picture_files.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
});
after(() => teardown(db));

step('file: only admins and owners set it; the stamp follows; members read the URL', async () => {
  for (const key of ['C', 'E', 'F', 'G', 'H'] as const) {
    await as(key);
    assert.equal(await failure('set_club_picture_url($1, $2)', [w.CLUB, fileUrl(w.CLUB)]), 'club_admin_required', key);
  }
  await as('B');
  await resetLimits();
  const at = await call<Date>('set_club_picture_url($1, $2)', [w.CLUB, fileUrl(w.CLUB)]);
  assert.ok(at instanceof Date);
  assert.equal((await stamp())?.toISOString(), at.toISOString());
  assert.deepEqual(await stored(), [{ image_url: fileUrl(w.CLUB), image_data_url: null }]);
  await as('C');
  assert.deepEqual(await rows('SELECT image_url FROM club_pictures WHERE club_id = $1', [w.CLUB]), [{ image_url: fileUrl(w.CLUB) }]);
  await as('H');
  assert.equal((await rows('SELECT 1 FROM club_pictures WHERE club_id = $1', [w.CLUB])).length, 0, 'other clubs cannot read it');
});

step('file: only https URLs of this club\'s content-addressed keys', async () => {
  for (const bad of [
    `http://clubedojogo-img.example.com/clubs/${w.CLUB}/${HASH}.webp`,
    fileUrl(w.OTHER_CLUB),
    fileUrl(w.CLUB, 'b'.repeat(63)),
    fileUrl(w.CLUB, HASH, 'gif'),
    `https://clubedojogo-img.example.com/clubs/${w.CLUB}/${HASH}.webp?x=1`,
    `https://evil example.com/clubs/${w.CLUB}/${HASH}.webp`,
    `https://${'a'.repeat(2048)}.com/clubs/${w.CLUB}/${HASH}.webp`,
    PNG,
  ]) {
    await as('B');
    await resetLimits();
    const { error } = await attempt('SELECT set_club_picture_url($1, $2)', [w.CLUB, bad]);
    assert.equal(error?.constraint, 'club_pictures_image_url_valid', bad.slice(0, 60));
  }
  await as('B');
  await resetLimits();
  const { error } = await attempt('SELECT set_club_picture_url($1, NULL)', [w.CLUB]);
  assert.equal(error?.constraint, 'club_pictures_one_image', 'no picture at all is a removal, not a file');
});

step('data URL and file replace each other; NULL removes either', async () => {
  await as('A');
  await resetLimits();
  await call('set_club_picture($1, $2)', [w.CLUB, PNG]);
  assert.deepEqual(await stored(), [{ image_url: null, image_data_url: PNG }]);
  await as('A');
  await resetLimits();
  await call('set_club_picture_url($1, $2)', [w.CLUB, fileUrl(w.CLUB, 'c'.repeat(64), 'jpg')]);
  assert.deepEqual(await stored(), [{ image_url: fileUrl(w.CLUB, 'c'.repeat(64), 'jpg'), image_data_url: null }]);
  await as('A');
  await resetLimits();
  assert.equal(await call('set_club_picture($1, NULL)', [w.CLUB]), null);
  assert.deepEqual(await stored(), []);
  assert.equal(await stamp(), null);
});

step('no direct writes, and a row never holds both', async () => {
  await as('B');
  const insert = await attempt('INSERT INTO club_pictures(club_id, image_url) VALUES ($1, $2)', [w.CLUB, fileUrl(w.CLUB)]);
  assert.equal(insert.error?.code, '42501');
  await asRoot();
  const both = await attempt('INSERT INTO club_pictures(club_id, image_data_url, image_url) VALUES ($1, $2, $3)', [w.CLUB, PNG, fileUrl(w.CLUB)]);
  assert.equal(both.error?.constraint, 'club_pictures_one_image');
});
