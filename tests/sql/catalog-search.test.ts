import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { catalogRankSql, normalizeSearch, normalizedSql } from '@clube-do-jogo/domain/search';
import { catalogSearchSql, type CatalogSearchOptions } from '../../apps/web/src/lib/catalog-search-sql';
import { connect } from './phase2-helpers';

const db = connect();
const id = (n: number) => `00000000-0000-4000-9631-${String(n).padStart(12, '0')}`;
const titles: Array<[string, string[], number, string?]> = [
  ['The Legend of Zelda: Ocarina of Time', [], 90], ['The Legend of Zelda: Breath of the Wild', ['BOTW'], 95], ['Zelda II', [], 40],
  ['Pokémon Red', ['Pokemon Vermelho'], 80], ['Pokémon Legends: Arceus', [], 70], ['Grand Theft Auto V', ['GTA 5'], 99, 'Q17'],
  ['Grand Theft Auto: San Andreas', [], 85], ['Gran Turismo 7', [], 60], ['Half-Life 2', [], 88], ['Half Life', [], 30],
  ['Final Fantasy VII', ['FF7'], 92], ['Final Fantasy X', [], 81], ['Fast & Furious', [], 10], ['Hades', ['Hades I'], 75, 'Q59756366'],
  ['Hades II', ['Hades 2'], 65], ['Elden Ring', [], 97], ['Eldest Souls', [], 20], ['Ring Fit Adventure', [], 35],
  ['The Last of Us', ['TLOU'], 93], ['The Witcher 3: Wild Hunt', [], 94], ['Witchery', [], 5], ['Minecraft', [], 98],
  ['Mine Craftsman', [], 1], ['Sonic the Hedgehog', [], 50], ['Señor Sonic', [], 2], ['Résident Évil 4', ['RE4'], 77],
  ['Kingdom Hearts', ['KH', 'Kingudamu', 'Hearts I', 'KH1', 'Kingdom', 'Hāts', 'KH Final', 'Hearts Final', 'Kingdom Hearts Última'], 55],
  ['Ōkami', ['Okami HD', 'Ōkami Zekkei-ban'], 45], ['Ori and the Blind Forest', [], 66],
];
const queries = ['', 'zelda', 'zelda ocrina', 'pokemon', 'pokémon', 'gta', 'gta 5', 'ff', 'ff7', 'half-life', 'half life', 'hades', 'hades 2',
  'eldn ring', 'elden', 'tlou', 'witcher', 'wticher', 'mine', 'sonic', 'resident evil', 're4', 'Q59756366', 'wikidata:Q17', 'a', '!!!', '%_',
  'ultima', 'última', 'zekkei', 'okami', 'ōkami', 'hats', 'senor', 'señor', 'kh', 'khf', 'ffx', 'grand auto', 'theft', 'auto v', 'ocarina tme',
  'heart', 'hearst', 'kingdomhearts', '  zelda  ', 'Zelda: Breath', 'wild', 'vermelho', 'pokemon vermelho', 'q17', 'ZELDA', 'orri'];
const typos = (word: string) => [
  ...(word.length < 3 ? [] : [`${word.slice(0, 2)}${word.slice(1)}`]),
  ...(word.length < 4 ? [] : [word.slice(0, 4), word.slice(1), word.slice(0, -1), `${word[1]}${word[0]}${word.slice(2)}`, `${word.slice(0, 2)}x${word.slice(3)}`]),
];
const derived = [...new Set(titles.flatMap(([title, aliases]) => [title, ...aliases]).flatMap(name => normalizeSearch(name).split(' ')).flatMap(typos))];
const oddAliases: Array<[string, string, string]> = [
  ['Quest of Zero', '[0:1]={Zerobased Saga,Firstslot Saga}', 'zerobased'],
  ['Grid Game', '{{Matrixalias One,Gridalias Two},{Tensoralias Three,Cubealias Four}}', 'tensoralias'],
  ['Lone Grid', '{{Singlecell Alias}}', 'singlecell'],
  ['Shifted Ten', '[5:12]={Fivealias,Sixalias,Sevenalias,Eightalias,Ninealias,Tenalias,Elevenalias,Twelvealias}', 'twelvealias'],
];
const optionSets: CatalogSearchOptions[] = [{}, { sort: 'rated' }, { limit: 3, offset: 2 }];

function previousSearch(query: string, options: CatalogSearchOptions) {
  const normalized = query.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const sort = options.sort === 'rated' ? "(p.payload->>'average_rating')::numeric DESC NULLS LAST,i.priority DESC" : 'i.priority DESC';
  const relevance = query.trim() ? 'CASE WHEN r.external THEN 0 ELSE COALESCE(r.rank,3) END,' : '';
  return {
    text: `SELECT p.payload FROM published_games p JOIN catalog_index i ON i.id=p.id
      CROSS JOIN LATERAL (SELECT CASE WHEN $5::text='' THEN 0 ELSE ${catalogRankSql('i.title', 'i.aliases', '$5::text', '$6')} END AS rank,
        EXISTS(SELECT 1 FROM external_game_ids e WHERE e.game_id=i.id AND (e.external_id=$4 OR e.provider||':'||e.external_id=$4)) AS external) r
      WHERE p.listed AND (r.rank IS NOT NULL OR r.external OR i.title ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a ILIKE $1))
      ORDER BY ${relevance}${sort},p.id LIMIT $2 OFFSET $3`,
    values: [`%${query.replace(/[\\%_]/g, '\\$&')}%`, Math.min(40, Math.max(1, options.limit || 24)), Math.max(0, options.offset || 0),
      query.trim(), normalized, normalized ? normalized.split(' ') : []],
  };
}

before(async () => {
  await db.connect();
  await db.query('BEGIN');
  await db.query('SET LOCAL search_path = cgdb, extensions');
  for (const [n, [title, aliases, priority, qid]] of titles.entries()) {
    await db.query('INSERT INTO catalog_index(id, title, aliases, priority) VALUES ($1, $2, $3, $4)', [id(n), title, aliases, priority]);
    await db.query('INSERT INTO published_games(id, payload, listed) VALUES ($1, $2, $3)',
      [id(n), { id: id(n), title, average_rating: n % 5 ? n : null }, n !== 7]);
    if (qid) await db.query("INSERT INTO external_game_ids(game_id, provider, external_id) VALUES ($1, 'wikidata', $2)", [id(n), qid]);
  }
  for (const [n, [title, aliases]] of oddAliases.entries()) {
    await db.query('INSERT INTO catalog_index(id, title, aliases, priority) VALUES ($1, $2, $3::text[], 50)', [id(100 + n), title, aliases]);
    await db.query('INSERT INTO published_games(id, payload, listed) VALUES ($1, $2, true)', [id(100 + n), { id: id(100 + n), title }]);
  }
});
after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

const ids = async (sql: { text: string; values: unknown[] }) => (await db.query(sql.text, sql.values)).rows.map(row => row.payload.title as string);

test('the search returns the same games in the same order as the row-by-row query it replaced', async () => {
  let matched = 0;
  for (const options of optionSets) for (const query of queries) {
    const expected = await ids(previousSearch(query, options));
    assert.deepEqual(await ids(catalogSearchSql(query, options)), expected, `${JSON.stringify(query)} ${JSON.stringify(options)}`);
    matched += expected.length;
  }
  assert.ok(matched > 200, 'the cases exercise real matches');
});

test('typos, prefixes and fragments of every name find the same games as the row-by-row query', async () => {
  for (const query of derived)
    assert.deepEqual(await ids(catalogSearchSql(query, {})), await ids(previousSearch(query, {})), JSON.stringify(query));
  assert.ok(derived.length > 150);
});

test('aliases stored off the usual one-based list are still found', async () => {
  for (const [title, , probe] of oddAliases) assert.ok((await ids(catalogSearchSql(probe, {}))).includes(title), `${probe} finds ${title}`);
  const words = oddAliases.flatMap(([, aliases]) => aliases.match(/[A-Z][a-z]+/g) ?? []).map(word => word.toLowerCase());
  for (const query of [...words, 'zerobased saga', 'matrixalias one', 'twelvealias', 'twelvealas'])
    for (const options of optionSets) {
      const expected = await ids(previousSearch(query, options));
      assert.deepEqual(await ids(catalogSearchSql(query, options)), expected, `${JSON.stringify(query)} ${JSON.stringify(options)}`);
    }
});

test('searches and sorted pages read the catalog through indexes', async () => {
  type Plan = { 'Node Type': string; 'Relation Name'?: string; 'Index Name'?: string; Plans?: Plan[] };
  const nodes = (plan: Plan): Plan[] => [plan, ...(plan.Plans ?? []).flatMap(nodes)];
  const cases: Array<[string, CatalogSearchOptions, string]> = [
    ['zelda', {}, 'catalog_index_title_words'], ['hades 2', {}, 'catalog_index_alias_words'], ['eldn ring', { sort: 'rated' }, 'catalog_index_title_words'],
    ['gta', {}, 'catalog_index_title_initials'], ['', {}, 'catalog_index_priority'], ['', { sort: 'rated' }, 'published_games_rating'],
    ['', { sort: 'recent' }, 'published_games_release'], ['', { sort: 'anticipated' }, 'published_games_release_end'], ['', { year: 2020 }, 'published_games_year'],
  ];
  await db.query('SET LOCAL enable_seqscan = off');
  try {
    for (const [query, options, index] of cases) {
      const { text, values } = catalogSearchSql(query, options);
      const { rows } = await db.query(`EXPLAIN (FORMAT JSON) ${text}`, values);
      const plan = nodes(rows[0]['QUERY PLAN'][0].Plan);
      const label = `${JSON.stringify(query)} ${JSON.stringify(options)}`;
      assert.deepEqual(plan.filter(node => node['Node Type'] === 'Seq Scan').map(node => node['Relation Name']), [], label);
      assert.ok(plan.some(node => node['Index Name'] === index), `${label} uses ${index}`);
    }
  } finally {
    await db.query('SET LOCAL enable_seqscan = on');
  }
});

test('the default planner keeps index scans on a full-size catalog without forcing enable_seqscan off', async () => {
  type Plan = { 'Node Type': string; 'Relation Name'?: string; 'Index Name'?: string; Plans?: Plan[] };
  const nodes = (plan: Plan): Plan[] => [plan, ...(plan.Plans ?? []).flatMap(nodes)];
  await db.query('SAVEPOINT planner_scale');
  try {
    await db.query(`INSERT INTO catalog_index(id, title, aliases, priority)
      SELECT ('00000000-0000-4000-9632-' || lpad(g::text, 12, '0'))::uuid,
        'Catalog Filler Title ' || g,
        CASE WHEN g % 7 = 0 THEN ARRAY['Filler Alias ' || g] ELSE ARRAY[]::text[] END,
        g % 100
      FROM generate_series(1, 8000) g`);
    await db.query(`INSERT INTO published_games(id, payload, listed)
      SELECT ('00000000-0000-4000-9632-' || lpad(g::text, 12, '0'))::uuid,
        jsonb_build_object('id', ('00000000-0000-4000-9632-' || lpad(g::text, 12, '0')), 'title', 'Catalog Filler Title ' || g),
        true
      FROM generate_series(1, 8000) g`);
    await db.query('ANALYZE catalog_index');
    await db.query('ANALYZE published_games');
    for (const query of ['zelda', 'gta', 'hades 2', 'zeroname']) {
      const { text, values } = catalogSearchSql(query, {});
      const { rows } = await db.query(`EXPLAIN (FORMAT JSON) ${text}`, values);
      const plan = nodes(rows[0]['QUERY PLAN'][0].Plan);
      assert.deepEqual(plan.filter(node => node['Node Type'] === 'Seq Scan').map(node => node['Relation Name']), [], query);
      assert.ok(plan.some(node => node['Index Name'] === 'catalog_index_alias_overflow'), `${query} uses catalog_index_alias_overflow`);
    }
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT planner_scale');
  }
});

test('the tiers still rank as before for typical searches', async () => {
  assert.deepEqual((await ids(catalogSearchSql('gta', {}))).slice(0, 2), ['Grand Theft Auto V', 'Grand Theft Auto: San Andreas']);
  assert.deepEqual(await ids(catalogSearchSql('wikidata:Q17', {})), ['Grand Theft Auto V']);
  assert.ok((await ids(catalogSearchSql('pokemon', {}))).includes('Pokémon Red'));
  assert.ok(!(await ids(catalogSearchSql('gran', {}))).includes(titles[7][0]), 'unlisted games stay hidden');
});

test('the first-letter guard before the acronym check never changes its answer', async () => {
  const acronym = "regexp_replace(t, '([a-z0-9])[a-z0-9]*\\s*', '\\1', 'g') LIKE q || '%'";
  const { rows } = await db.query(`SELECT
      count(*) FILTER (WHERE (${acronym}) IS DISTINCT FROM (left(t, 1) = left(q, 1) AND ${acronym}))::int AS differ,
      count(*) FILTER (WHERE ${acronym})::int AS hits
    FROM (SELECT ${normalizedSql('title')} AS t FROM unnest($1::text[]) title) titles CROSS JOIN unnest($2::text[]) q`,
  [titles.flatMap(([title, aliases]) => [title, ...aliases]), queries.map(normalizeSearch).filter(q => q && !q.includes(' '))]);
  assert.ok(rows[0].hits >= 3, 'some acronyms match');
  assert.equal(rows[0].differ, 0);
});
