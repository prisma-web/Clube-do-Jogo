import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { catalogRankSql, foldedSql, normalizeSearch, normalizedSql, quickNormalizedSql, searchQueriesSql } from '@clube-do-jogo/domain/search';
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
  const values: unknown[] = [`%${query.replace(/[\\%_]/g, '\\$&')}%`, Math.min(40, Math.max(1, options.limit || 24)), Math.max(0, options.offset || 0),
    query.trim(), normalized];
  const rank = catalogRankSql('i.title', 'i.aliases', searchQueriesSql(normalized, (value, cast) => `$${values.push(value)}::${cast}`));
  return {
    text: `SELECT p.payload FROM published_games p JOIN catalog_index i ON i.id=p.id
      CROSS JOIN LATERAL (SELECT CASE WHEN $5::text='' THEN 0 ELSE ${rank} END AS rank,
        EXISTS(SELECT 1 FROM external_game_ids e WHERE e.game_id=i.id AND (e.external_id=$4 OR e.provider||':'||e.external_id=$4)) AS external) r
      WHERE p.listed AND (r.rank IS NOT NULL OR r.external OR i.title ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(i.aliases) a WHERE a ILIKE $1))
      ORDER BY ${relevance}${sort},p.id LIMIT $2 OFFSET $3`,
    values,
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
    ['zelda', {}, 'catalog_index_title_words'], ['hades 2', {}, 'catalog_index_alias_words'], ['witcher 4', {}, 'catalog_index_title_words'], ['eldn ring', { sort: 'rated' }, 'catalog_index_title_words'],
    ['gta', {}, 'catalog_index_title_initials'], ['', {}, 'catalog_index_priority'], ['', { sort: 'rated' }, 'published_games_rating'],
    ['', { sort: 'recent' }, 'published_games_release'], ['', { sort: 'anticipated' }, 'published_games_upcoming'], ['', { year: 2020 }, 'published_games_year'],
    ['', { sort: 'announced' }, 'published_games_announced'],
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
    for (const query of ['zelda', 'gta', 'hades 2', 'zeroname', 'hades ii', 'final fantasy 13', 'final fantasy xiii']) {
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

test('one- and two-letter searches find the same games as the row-by-row query', async () => {
  const extra: Array<[string, string[]]> = [
    ['Straße Kit', ['ß-Edition']], ['ÆON Flux', []], ['İt Takes Two', ['Ít']], ['F.F. Deluxe', []], ['K-H Saga', []], ['Ñandú', []],
    ['100% Orange', ['50_50']], ['Under_score', []], ['Back\\slash', []], ['IT', []], ['Ōtomo', ['Ō']], ['Tetris 99', ['T 9']],
  ];
  const curated = ['it', 'i', 't', 'ti', 'kh', 'k h', 'ff', 'f f', 'f.f', 'k-h', 'ß', 'ss', 'ñ', 'n', 'ō', 'o', 'æ', 'ae', 'é', 'e', '%', '_',
    'a%', 'i_', '\\', '10', '99', '0', '2', 'a b', 'it t', 't t', 'İ', 'ı', 'IT', ' it ', 'ít', 'x', 'q', 'ok', 'ta tw', 'b s', 't 9', '0%',
    'h 2', 'gt a', 're', 'ōt', 'ün', 'ÍT', 'I T', 'it2', 'a-b-c', 'rïnk'];
  await db.query('SAVEPOINT short_searches');
  try {
    for (const [n, [title, aliases]] of extra.entries()) {
      await db.query('INSERT INTO catalog_index(id, title, aliases, priority) VALUES ($1, $2, $3, $4)', [id(200 + n), title, aliases, 30 + n]);
      await db.query('INSERT INTO published_games(id, payload, listed) VALUES ($1, $2, true)', [id(200 + n), { id: id(200 + n), title }]);
    }
    const names = [...titles, ...extra].flatMap(([title, aliases]) => [title, ...aliases]).map(normalizeSearch);
    const fragments = [...new Set(names.flatMap(name => Array.from({ length: name.length }, (_, i) => [name.slice(i, i + 1), name.slice(i, i + 2)]).flat()))]
      .filter(fragment => fragment.trim() && !curated.includes(fragment));
    assert.ok(fragments.length > 150);
    for (const query of [...curated, ...fragments])
      for (const options of curated.includes(query) ? optionSets : [{}]) {
        const expected = await ids(previousSearch(query, options));
        assert.deepEqual(await ids(catalogSearchSql(query, options)), expected, `${JSON.stringify(query)} ${JSON.stringify(options)}`);
      }
    await db.query('UPDATE catalog_index SET aliases = ARRAY[NULL]::text[] WHERE id = $1', [id(201)]);
    assert.deepEqual(await ids(catalogSearchSql('kh')), await ids(previousSearch('kh', {})), 'a null alias keeps the existing rank');
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT short_searches');
  }
});

test('a two-letter search ranks only the games that can contain it', async () => {
  type Plan = { 'Subplan Name'?: string; 'Actual Rows'?: number; Plans?: Plan[] };
  const nodes = (plan: Plan): Plan[] => [plan, ...(plan.Plans ?? []).flatMap(nodes)];
  await db.query('SAVEPOINT short_scale');
  try {
    await db.query(`INSERT INTO catalog_index(id, title, aliases, priority)
      SELECT ('00000000-0000-4000-9633-' || lpad(g::text, 12, '0'))::uuid, 'Filler Game ' || g, ARRAY['Filler Alias ' || g], g % 100
      FROM generate_series(1, 2000) g`);
    for (const query of ['kh', 'ff', 'k', 'k h', 'z']) {
      const { text, values } = catalogSearchSql(query, {});
      const { rows } = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${text}`, values);
      const ranked = nodes(rows[0]['QUERY PLAN'][0].Plan).find(node => node['Subplan Name'] === 'CTE n');
      assert.ok(ranked && (ranked['Actual Rows'] ?? Infinity) < titles.length, `${query} ranked ${ranked?.['Actual Rows']} rows`);
    }
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT short_scale');
  }
});

test('the ASCII shortcut folds and normalizes every name exactly like the indexed expression', async () => {
  const samples = [...titles.flatMap(([title, aliases]) => [title, ...aliases]), 'ÁÉÍÓÚ Çedilla', 'Straße', 'ÆON', 'İstanbul', 'Ōkami Ōtomo', 'ǅemal',
    'ﬁnal', 'Ⅻ Roman', '１２３ Fullwidth', 'Ñandú', 'Señor', '  spaced  ', '', 'áccent', 'Zoë & Ünïcødé', 'Ελληνικά', '日本語ゲーム', 'emoji 🎮 game', 'tab\there'];
  const { rows } = await db.query(`SELECT count(*) FILTER (WHERE ${quickNormalizedSql('s')} IS DISTINCT FROM ${normalizedSql('s')})::int AS words,
      count(*) FILTER (WHERE ${foldedSql('s')} IS DISTINCT FROM translate(lower(s), 'áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż', 'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz'))::int AS folds,
      count(*)::int AS total
    FROM unnest($1::text[] || ARRAY[NULL::text]) s`, [samples]);
  assert.deepEqual(rows[0], { words: 0, folds: 0, total: samples.length + 1 });
});

test('a written number and its roman numeral find the same sequels, as whole words only', async () => {
  const sequels: Array<[string, string[]]> = [
    ['The Witcher IV', []], ['Humankind II', []], ['Kingdom Hearts IV', []], ['Final Fantasy XIII', []], ['Mega Man X', []], ['Mega Man 10', []],
    ['Grand Theft Auto: Vice City', []], ['X-Men', []], ['I Am Setsuna', []], ['Ivory Tower', []], ['Hawaii Party', []], ['Saga Eleven', ['Saga 11']],
  ];
  await db.query('SAVEPOINT numerals');
  try {
    for (const [n, [title, aliases]] of sequels.entries()) {
      await db.query('INSERT INTO catalog_index(id, title, aliases, priority) VALUES ($1, $2, $3, $4)', [id(300 + n), title, aliases, 20 + n]);
      await db.query('INSERT INTO published_games(id, payload, listed) VALUES ($1, $2, true)', [id(300 + n), { id: id(300 + n), title }]);
    }
    const found = async (query: string) => ids(catalogSearchSql(query, {}));
    assert.deepEqual(await found('witcher 4'), ['The Witcher IV']);
    assert.deepEqual(await found('the witcher 4'), ['The Witcher IV']);
    assert.deepEqual(await found('humankind 2'), ['Humankind II']);
    assert.deepEqual(await found('kingdom hearts 4'), ['Kingdom Hearts IV']);
    assert.deepEqual(await found('final fantasy 7'), ['Final Fantasy VII']);
    assert.deepEqual(await found('final fantasy 13'), ['Final Fantasy XIII']);
    assert.deepEqual(await found('grand theft auto 5'), ['Grand Theft Auto V']);
    assert.ok((await found('13')).includes('Final Fantasy XIII'));
    assert.ok((await found('saga xi')).includes('Saga Eleven'), 'a roman numeral finds an alias written with the number');
    assert.deepEqual((await found('mega man 10')).sort(), ['Mega Man 10', 'Mega Man X']);
    assert.deepEqual(await found('mega man x'), ['Mega Man X'], 'a lone x is a letter, not ten');
    assert.ok(!(await found('x men')).includes('Mega Man 10'));
    assert.ok(!(await found('setsuna 1')).includes('I Am Setsuna'), '1 is never written as i');
    assert.ok(!(await found('4')).includes('Ivory Tower'), 'iv inside a word does not count');
    assert.ok(!(await found('2')).includes('Hawaii Party'), 'ii inside a word does not count');
    for (const query of ['witcher 4', 'witcher iv', 'humankind 2', 'humankind ii', 'final fantasy 13', 'final fantasy xiii', 'xiii', '13', '4', 'iv', '2',
      'ff 13', 'mega man 10', 'mega man x', 'grand theft auto 5', 'gta 5', 'saga xi', 'saga 11', 'zelda 2', 'hades ii', 'final fantasy 10', 'x men'])
      for (const options of optionSets) {
        const expected = await ids(previousSearch(query, options));
        assert.deepEqual(await ids(catalogSearchSql(query, options)), expected, `${JSON.stringify(query)} ${JSON.stringify(options)}`);
      }
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT numerals');
  }
});
