import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { matchesSearch, searchKey } from '@clube-do-jogo/domain/search';
import type { CatalogGame } from '@clube/catalog-contracts';
import { publicCatalogGame } from '../../apps/web/src/lib/public-catalog';
import type { Game } from '../../apps/web/src/lib/types';
import { productionLinksSql, visitorGames } from '../../apps/web/src/lib/visitor-catalog';
import { connect } from './phase2-helpers';

const db = connect();
const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-9701-${String(n).padStart(12, '0')}`;
const [CATALOG, CLUB] = [1, 2];

const record = (n: number, extra: Partial<CatalogGame> = {}): CatalogGame => ({
  id: id(CATALOG, n), title: `Jogo ${n}`, aliases: [], description: `Sinopse ${n}`, release_year: 2020, release_date: '2020-09-17', duration_hours: 22.5,
  average_rating: 93.47, genres: ['role-playing video game', 'ação'], platforms: ['Nintendo Switch'], image_url: `https://img.clube.test/${n}.webp`,
  screenshot_urls: [`https://img.clube.test/${n}-1.webp`], trailer_url: 'https://youtu.be/1', revision: 3, ...extra,
});
const records = [
  record(1),
  record(2, { image_url: null, trailer_url: null, release_year: null, release_date: null, duration_hours: null, average_rating: null, genres: [], platforms: [], screenshot_urls: [] }),
  record(3, { average_rating: 100, duration_hours: 0.1 }),
  record(4),
  record(5),
  record(6),
];

async function link(catalogId: string, gameId: string, columns: { igdb_id: number | null; platform_ids: number[] }, reverted = false) {
  await db.query('INSERT INTO public.games(id, title, igdb_id, platform_ids) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [gameId, 'Nome antigo', columns.igdb_id, columns.platform_ids]);
  await db.query(`INSERT INTO cgdb.production_game_links(catalog_id, game_id, previous_game, reverted_at)
    SELECT $1, $2, to_jsonb(g), CASE WHEN $3 THEN now() END FROM public.games g WHERE g.id = $2`, [catalogId, gameId, reverted]);
  if (!reverted) await db.query('INSERT INTO public.catalog_game_links(catalog_id, game_id, revision) VALUES ($1, $2, 0)', [catalogId, gameId]);
}

before(async () => {
  await db.connect();
  await db.query('BEGIN');
  await link(id(CATALOG, 1), id(CLUB, 1), { igdb_id: 113112, platform_ids: [6, 130] });
  await link(id(CATALOG, 2), id(CLUB, 2), { igdb_id: null, platform_ids: [] });
  await link(id(CATALOG, 4), id(CLUB, 4), { igdb_id: 7, platform_ids: [48] }, true);
  await link(id(CATALOG, 99), id(CATALOG, 5), { igdb_id: 8, platform_ids: [] });
});
after(async () => {
  await db.query('ROLLBACK');
  await db.end();
});

test('a visitor is served the ids and columns the club database gives a member', async () => {
  const { rows } = await db.query('SELECT catalog_id, game FROM public.project_catalog_games($1)', [JSON.stringify(records)]);
  const game = new Map(rows.map((row) => [row.catalog_id as string, row.game as Game | null]));
  const member = records.flatMap(({ id: catalogId }) => game.get(catalogId) ?? []).map(publicCatalogGame);
  const { rows: links } = await db.query(productionLinksSql.replace('FROM production', 'FROM cgdb.production'), [records.map((entry) => entry.id)]);
  const visitor = visitorGames(records, links);
  assert.deepEqual(visitor.map((entry) => entry.id), [id(CLUB, 1), id(CLUB, 2), id(CATALOG, 3), id(CATALOG, 4), id(CATALOG, 6)]);
  assert.deepEqual(visitor, member.map((entry) => Object.fromEntries(Object.entries(entry).filter(([column]) => column !== 'created_at'))));
});

test('signed-out search folds and matches text the way private.matches_search does', async () => {
  const texts = ['João Avilés', 'ŁÓDŹ  Ñandú—123', 'Pokémon: Edição', '', '   ', '!!!', 'São_Paulo%', 'Ōkami', 'ÇA VA', 'kart kart'];
  const searches = ['joao', 'AVI jo', 'odz', 'lodz 12', 'pokemon edicao', '', '  ', '!!!', 'paulo sao', 'okam', 'ca', 'art', '_', '%', 'kart  kart'];
  const lowered = (text: string) => text.toLowerCase();
  for (const text of texts) {
    const { rows: [{ key }] } = await db.query('SELECT private.search_key($1) AS key', [lowered(text)]);
    assert.equal(searchKey(text), key, text);
    for (const search of searches) {
      const { rows: [{ found }] } = await db.query('SELECT private.matches_search($1, $2) AS found', [lowered(text), lowered(search)]);
      assert.equal(matchesSearch(text, search), found, `${text} / ${search}`);
    }
  }
});
