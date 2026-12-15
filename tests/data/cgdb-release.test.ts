import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertCatalogSchema,
  buildRelease,
  catalogMediaBase,
  chunks,
  mediaUrl,
  planProductionLinks,
} from '../../scripts/cgdb/release.mjs';

const BASE = 'https://img.example.net/catalog';
const HADES = '97431c5e-19e9-53c7-ac5f-a44d485530c8';
const MIKU = '1d5c0a8e-2f0b-5c43-9a0e-111111111111';
const DRAFT = '2a6b1b9f-3c1d-5d54-8b1f-222222222222';
const SHOT_A = 'a'.repeat(64);
const SHOT_B = 'b'.repeat(64);
const COVER = `catalog/covers/${'c'.repeat(64)}.webp`;

const record = (overrides: Record<string, unknown> = {}) => ({
  id: HADES,
  title: 'Hades',
  aliases: ['Hades I'],
  description: 'Fuja do Submundo.',
  platforms: ['Nintendo Switch'],
  genres: ['Roguelite'],
  release_year: 2020,
  revision: 3,
  readiness: 'ready',
  priority: 9000,
  qid: 'Q59756366',
  image_url: `/api/local-catalog/${HADES}/cover`,
  screenshot_urls: [`/api/local-catalog/${HADES}/screenshots/${SHOT_A}`],
  ...overrides,
});

const manifest = {
  publicBase: BASE,
  games: {
    [HADES]: { cover: COVER, screenshots: { [SHOT_A]: `catalog/screenshots/${SHOT_A}.webp` } },
    [MIKU]: { cover: `catalog/covers/${'d'.repeat(64)}.webp` },
  },
};

test('a ready record becomes a listed row with R2 media and its Wikidata id', () => {
  const release = buildRelease({ games: [record()], manifest, mediaBase: BASE });
  assert.deepEqual(release.problems, []);
  assert.equal(release.rows.length, 1);
  const [row] = release.rows;
  assert.equal(row.listed, true);
  assert.equal(row.revision, 3);
  assert.equal(row.priority, 9000);
  assert.deepEqual(row.aliases, ['Hades I']);
  assert.equal(row.payload.image_url, `${BASE}/covers/${'c'.repeat(64)}.webp`);
  assert.deepEqual(row.payload.screenshot_urls, [`${BASE}/screenshots/${SHOT_A}.webp`]);
  assert.equal(row.payload.description, 'Fuja do Submundo.');
  assert.deepEqual(row.externalIds, [
    { provider: 'wikidata', external_id: 'Q59756366', source_url: 'https://www.wikidata.org/wiki/Q59756366' },
  ]);
});

test('legacy records are released unlisted and records under review are skipped', () => {
  const release = buildRelease({
    games: [
      record({ id: MIKU, title: 'Project Diva Mega Mix', readiness: 'legacy', qid: null, platforms: [], description: '',
        image_url: `/api/local-catalog/${MIKU}/cover`, screenshot_urls: [] }),
      record({ id: DRAFT, title: 'Rascunho', readiness: 'review', qid: 'Q1' }),
    ],
    manifest,
    mediaBase: BASE,
  });
  assert.deepEqual(release.problems, []);
  assert.deepEqual(release.skipped, { review: 1 });
  assert.equal(release.rows.length, 1);
  assert.equal(release.rows[0].listed, false);
  assert.deepEqual(release.rows[0].externalIds, []);
  assert.deepEqual(release.stats, {
    records: 2, release: 1, listed: 0, legacy: 1, withCover: 1, screenshots: 0, externalIds: 0, announced: 0, awaitingRelease: 0,
  });
});

test('the announcement, an open release and the popularity travel to the index and the payload', () => {
  const release = buildRelease({
    games: [
      record({ release_year: null, releases: [], releasePending: true, popularity: 240,
        announcement: { at: '2026-12-10', source: 'wikidata-p6949', checkedAt: '2026-12-15T10:00:00Z' } }),
      record({ id: MIKU, qid: 'Q2', title: 'Datado', release_year: 2027, releasePending: true, popularity: -3,
        image_url: `/api/local-catalog/${MIKU}/cover`, screenshot_urls: [] }),
    ],
    manifest,
    mediaBase: BASE,
  });
  assert.deepEqual(release.problems, []);
  const [announced, dated] = release.rows;
  assert.deepEqual([announced.payload.announced_at, announced.payload.announced_source, announced.payload.awaiting_release], ['2026-12-10', 'wikidata-p6949', true]);
  assert.equal(announced.popularity, 100, 'popularity stays within the 0–100 the index uses');
  assert.equal(dated.popularity, 0);
  assert.ok(!('awaiting_release' in dated.payload), 'a game with a release year is never awaiting a date');
  assert.ok(!('announced_at' in dated.payload));
  assert.deepEqual([release.stats.announced, release.stats.awaitingRelease], [1, 1]);
});

test('an edition pack cover keeps the main published cover', () => {
  const release = buildRelease({
    games: [record({ image_url: `/api/local-catalog/${HADES}/cover?v=3&editions=2` })],
    manifest,
    mediaBase: BASE,
  });
  assert.deepEqual(release.problems, []);
  assert.equal(release.rows[0].payload.image_url, `${BASE}/covers/${'c'.repeat(64)}.webp`);
});

test('the published cover carries the stored aspect so apps know its shape before it loads', () => {
  const cover = (stored: Record<string, number>) =>
    buildRelease({ games: [record({ provenance: { cover: stored } })], manifest, mediaBase: BASE }).rows[0].payload.image_url;
  assert.equal(cover({ width: 1920, height: 1080, storedWidth: 600, storedHeight: 338 }), `${BASE}/covers/${'c'.repeat(64)}.webp?ar=1.775`);
  assert.equal(cover({ width: 600, height: 900 }), `${BASE}/covers/${'c'.repeat(64)}.webp?ar=0.667`);
  assert.equal(cover({}), `${BASE}/covers/${'c'.repeat(64)}.webp`);
});

test('media missing from the publisher manifest refuses the release', () => {
  const release = buildRelease({
    games: [record({ screenshot_urls: [`/api/local-catalog/${HADES}/screenshots/${SHOT_B}`] }), record({ id: DRAFT, qid: 'Q2', image_url: `/api/local-catalog/${DRAFT}/cover`, screenshot_urls: [] })],
    manifest,
    mediaBase: BASE,
  });
  assert.equal(release.problems.length, 2);
  assert.match(release.problems[0], /screenshot sem objeto publicado/);
  assert.match(release.problems[1], new RegExp(`${DRAFT}.*capa sem objeto publicado`));
});

test('repeated ids and Wikidata ids are problems, not silent overwrites', () => {
  const release = buildRelease({
    games: [record(), record(), record({ id: MIKU, image_url: `/api/local-catalog/${MIKU}/cover`, screenshot_urls: [] })],
    manifest,
    mediaBase: BASE,
  });
  assert.deepEqual(release.problems, [
    `${HADES}: id repetido no catalog.json`,
    `${MIKU} (Hades): Q59756366 já pertence a ${HADES}`,
  ]);
});

test('media URLs come only from catalog object keys', () => {
  assert.equal(mediaUrl(BASE, COVER), `${BASE}/covers/${'c'.repeat(64)}.webp`);
  assert.equal(mediaUrl(BASE, 'avatars/x.webp'), null);
  assert.equal(mediaUrl(BASE, `catalog/covers/../${'c'.repeat(64)}.webp`), null);
  assert.equal(mediaUrl(BASE, undefined), null);
});

test('the media base must be the https catalog prefix', () => {
  assert.equal(catalogMediaBase('https://img.example.net/catalog/'), BASE);
  assert.throws(() => catalogMediaBase('https://img.example.net'), /\/catalog/);
  assert.throws(() => catalogMediaBase('https://img.example.net/catalog?x=1'), /sem query/);
  assert.throws(() => catalogMediaBase('http://127.0.0.1:54381/catalog'), /https/);
  assert.equal(catalogMediaBase('http://127.0.0.1:54381/catalog', { allowHttp: true }), 'http://127.0.0.1:54381/catalog');
  assert.throws(() => catalogMediaBase(undefined), /MEDIA_PUBLIC_URL/);
});

test('the loader writes only to a catalog schema', () => {
  assert.equal(assertCatalogSchema('cgdb'), 'cgdb');
  assert.equal(assertCatalogSchema('cgdb_rehearsal'), 'cgdb_rehearsal');
  for (const name of ['public', 'auth', 'storage', 'CGDB', 'cgdb;drop', 'cgdb.public', '', undefined])
    assert.throws(() => assertCatalogSchema(name as string), /Schema recusado/);
});

test('batches keep every row in order', () => {
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunks([], 500), []);
});

const entry = (productionId: string, cgdbId: string, title: string, cgdbTitle: string, refs: Record<string, number>) => ({
  key: `prod:${productionId}`, kind: 'game', productionId, cgdbId, title, cgdbTitle, refs, status: 'matched',
});
const PROD = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('one production game per CGDB id is linked; duplicates are held with their primary', () => {
  const plan = planProductionLinks([
    entry(PROD(1), HADES, 'Hades', 'Hades', { vote: 3 }),
    entry(PROD(2), MIKU, 'Saints Row IV', 'Saints Row IV', { vote: 8 }),
    entry(PROD(3), MIKU, 'Saints Row IV: Re-Elected', 'Saints Row IV', { vote: 9, backlog: 1 }),
    entry(PROD(4), DRAFT, 'Pokémon X', 'Pokémon X and Y', { vote: 1 }),
    entry(PROD(5), DRAFT, 'Pokémon Y', 'Pokémon X and Y', { vote: 4 }),
    { key: 'igdb:1', kind: 'goty-unlinked', productionId: null, cgdbId: HADES, status: 'matched' },
  ]);
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.links.map(({ gameId, catalogId }) => [gameId, catalogId]), [
    [PROD(1), HADES],
    [PROD(2), MIKU],
    [PROD(5), DRAFT],
  ]);
  assert.deepEqual(plan.held.map(({ gameId, primaryGameId }) => [gameId, primaryGameId]), [
    [PROD(3), PROD(2)],
    [PROD(4), PROD(5)],
  ]);
});

test('unmatched, invalid or repeated production games block the plan', () => {
  const plan = planProductionLinks([
    entry(PROD(1), HADES, 'Hades', 'Hades', {}),
    entry(PROD(1), MIKU, 'Hades de novo', 'Hades', {}),
    { ...entry(PROD(2), '', 'Sem ficha', '', {}), status: 'unresolved' },
    entry('not-a-uuid', HADES, 'Quebrado', 'Hades', {}),
  ]);
  assert.equal(plan.links.length, 1);
  assert.deepEqual(plan.problems, [
    `prod:${PROD(1)}: jogo de produção repetido no mapeamento`,
    `prod:${PROD(2)} (Sem ficha): sem jogo do CGDB (status unresolved)`,
    'prod:not-a-uuid: productionId inválido',
  ]);
  assert.throws(() => planProductionLinks(undefined as unknown as unknown[]), /entries/);
});
