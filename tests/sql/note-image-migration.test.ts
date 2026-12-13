import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createMediaS3Client } from '../../apps/web/src/lib/media-s3';
import { moveNoteImages } from '../../scripts/media/note-images.mjs';
import { startFakeS3 } from '../backup/fake-s3.mjs';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9515);
const db = connect();
const { asRoot, rows } = helpers(db, w);
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG = `data:image/png;base64,${PNG_BASE64}`;
const GIF = `data:image/gif;base64,${Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1').toString('base64')}`;
const BROKEN = 'data:image/png;base64,AAAA';
const keyOf = (user: string, dataUrl: string, ext: string) =>
  `notes/${user}/${createHash('sha256').update(Buffer.from(dataUrl.split(',')[1], 'base64')).digest('hex')}.${ext}`;

let s3: Awaited<ReturnType<typeof startFakeS3>>;

before(async () => {
  s3 = await startFakeS3('clubedojogo-private');
  await setup(db, w);
  await asRoot();
  const note = (n: number, user: string, body: string, image: string | null) =>
    db.query(
      `INSERT INTO game_notes(id, user_id, game_id, body, image_data_url, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, now(), '2026-12-01T10:00:00Z')`,
      [w.id(700 + n), user, w.GAMES[0], body, image],
    );
  await note(1, w.U.C, '', PNG);
  await note(2, w.U.D, 'com gif', GIF);
  await note(3, w.U.C, 'mesma imagem', PNG);
  await note(4, w.U.C, 'quebrada', BROKEN);
  await note(5, w.U.C, 'só texto', null);
  await db.query(
    `INSERT INTO cycle_note_snapshots(club_id, cycle_month, note_id, user_id, game_id, body, image_data_url, created_at, updated_at)
     VALUES ($1, '2026-10', $2, $3, $4, '', $5, now(), now())`,
    [w.CLUB, w.id(701), w.U.C, w.GAMES[1], PNG],
  );
});
after(async () => {
  await teardown(db);
  await s3.close();
});

const imageState = () =>
  rows<{ id: string; image_key: string | null; bytes: number | null; updated_at: Date }>(
    `SELECT id::text, image_key, octet_length(image_data_url) AS bytes, updated_at FROM game_notes WHERE id::text LIKE $1 ORDER BY id`,
    [`%-9515-%`],
  );

test('a dry run reports what would move and changes nothing', async () => {
  const report = await moveNoteImages(db, createMediaS3Client(s3.config), { batch: 2 });
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.tables.game_notes.wouldMove, 3);
  assert.deepEqual(report.tables.game_notes.reasons, { unreadable: 1 });
  assert.equal(report.tables.cycle_note_snapshots.wouldMove, 1);
  assert.equal(s3.objects.size, 0);
  assert.equal((await imageState()).filter((note) => note.image_key).length, 0);
});

test('executing moves every readable image, keeps updated_at, and dedups identical bytes', async () => {
  const report = await moveNoteImages(db, createMediaS3Client(s3.config), { execute: true, batch: 2 });
  assert.equal(report.tables.game_notes.updated, 3);
  assert.equal(report.tables.game_notes.uploaded, 2);
  assert.equal(report.tables.game_notes.alreadyStored, 1);
  assert.equal(report.tables.cycle_note_snapshots.updated, 1);
  assert.equal(report.tables.cycle_note_snapshots.alreadyStored, 1);
  const state = await imageState();
  assert.deepEqual(state.map(({ image_key, bytes }) => ({ image_key, bytes })), [
    { image_key: keyOf(w.U.C, PNG, 'png'), bytes: null },
    { image_key: keyOf(w.U.D, GIF, 'gif'), bytes: null },
    { image_key: keyOf(w.U.C, PNG, 'png'), bytes: null },
    { image_key: null, bytes: BROKEN.length },
    { image_key: null, bytes: null },
  ]);
  assert.ok(state.every((note) => note.updated_at.toISOString() === '2026-12-01T10:00:00.000Z'), 'clients do not see a new version');
  assert.deepEqual(await rows('SELECT image_key, image_data_url FROM cycle_note_snapshots WHERE note_id = $1', [w.id(701)]), [
    { image_key: keyOf(w.U.C, PNG, 'png'), image_data_url: null },
  ]);
  const stored = s3.objects.get(keyOf(w.U.C, PNG, 'png'));
  assert.deepEqual(stored?.body, Buffer.from(PNG_BASE64, 'base64'));
  assert.equal(stored?.headers['cache-control'], 'private, max-age=31536000, immutable');
  assert.equal(stored?.headers['content-type'], 'image/png');
  assert.equal(s3.objects.get(keyOf(w.U.D, GIF, 'gif'))?.headers['content-type'], 'image/gif');
});

test('a second run is a no-op', async () => {
  const puts = s3.requests.filter((request) => request.method === 'PUT').length;
  const report = await moveNoteImages(db, createMediaS3Client(s3.config), { execute: true });
  assert.equal(report.tables.game_notes.found, 1, 'only the unreadable legacy image is left');
  assert.equal(report.tables.game_notes.updated, 0);
  assert.equal(report.tables.cycle_note_snapshots.found, 0);
  assert.equal(s3.requests.filter((request) => request.method === 'PUT').length, puts);
});

test('an edit that lands between the read and the update is never overwritten', async () => {
  await db.query(`UPDATE game_notes SET image_data_url = $2, image_key = NULL WHERE id = $1`, [w.id(705), PNG]);
  const storage = createMediaS3Client(s3.config);
  const racing = {
    ...storage,
    head: async (key: string) => {
      await db.query(`UPDATE game_notes SET image_data_url = $2 WHERE id = $1`, [w.id(705), GIF]);
      return storage.head(key);
    },
  };
  const report = await moveNoteImages(db, racing, { execute: true });
  assert.equal(report.tables.game_notes.changedMeanwhile, 1);
  assert.deepEqual(await rows('SELECT image_key, image_data_url FROM game_notes WHERE id = $1', [w.id(705)]), [{ image_key: null, image_data_url: GIF }]);
});
